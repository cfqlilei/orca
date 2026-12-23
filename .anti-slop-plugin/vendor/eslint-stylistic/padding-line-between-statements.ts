// Vendored from ESLint Stylistic; see UPSTREAM.md and LICENSE in this directory.
import type { ESTree, CreateRule } from '@oxlint/plugins'
import { isSingleLine } from './padding-line-ast.ts'
import { StatementTypes } from './padding-line-statements.ts'
import { getActualLastToken, PaddingTypes, type Token } from './padding-line-verification.ts'
import type {
  RuleOptions,
  SelectorOption,
  StatementOption,
} from './padding-line-options.d.ts'

type ASTNode = ESTree.Node

/**
 * This rule is a replica of padding-line-between-statements.
 *
 * Ideally we would want to extend the rule support typescript specific support.
 * But since not all the state is exposed by the eslint and eslint has frozen stylistic rules,
 * (see - https://eslint.org/blog/2020/05/changes-to-rules-policies for details.)
 * we are forced to re-implement the rule here.
 *
 * We have tried to keep the implementation as close as possible to the eslint implementation, to make
 * patching easier for future contributors.
 *
 * Reference rule - https://github.com/eslint/eslint/blob/main/lib/rules/padding-line-between-statements.js
 */

function isSelectorOption(option: StatementOption): option is SelectorOption {
  return typeof option === 'object' && !Array.isArray(option)
}

/** Build the vendored padding rule with caller-owned, typed policy options. */
export default function createPaddingLineRule(options: RuleOptions): CreateRule {
return {
  meta: {
    type: 'layout',
    docs: {
      description: 'Require or disallow padding lines between statements',
    },
    fixable: 'whitespace',
    hasSuggestions: false,
    // This is intentionally an array schema as you can pass 0..n config objects
    schema: {
      $defs: {
        paddingType: {
          type: 'string',
          enum: Object.keys(PaddingTypes),
        },
        statementType: {
          type: 'string',
          enum: Object.keys(StatementTypes),
        },
        selectorOption: {
          type: 'object',
          properties: {
            selector: {
              type: 'string',
            },
            lineMode: {
              type: 'string',
              enum: ['any', 'singleline', 'multiline'],
            },
          },
          required: ['selector'],
          additionalProperties: false,
        },
        statementMatcher: {
          anyOf: [
            { $ref: '#/$defs/statementType' },
            { $ref: '#/$defs/selectorOption' },
          ],
        },
        statementOption: {
          anyOf: [
            { $ref: '#/$defs/statementMatcher' },
            {
              type: 'array',
              items: { $ref: '#/$defs/statementMatcher' },
              minItems: 1,
              uniqueItems: true,
              additionalItems: false,
            },
          ],
        },
      },
      type: 'array',
      additionalItems: false,
      items: {
        type: 'object',
        properties: {
          blankLine: { $ref: '#/$defs/paddingType' },
          prev: { $ref: '#/$defs/statementOption' },
          next: { $ref: '#/$defs/statementOption' },
        },
        additionalProperties: false,
        required: ['blankLine', 'prev', 'next'],
      },
    },
    messages: {
      unexpectedBlankLine: 'Unexpected blank line before this statement.',
      expectedBlankLine: 'Expected blank line before this statement.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode

    const selectorMatchedNodes = new Map<string, Set<ASTNode>>()
    const pendingPairs: { prevNode: ASTNode, nextNode: ASTNode }[] = []

    function collectSelectorOption(option: StatementOption): void {
      if (Array.isArray(option)) {
        for (const item of option)
          {collectSelectorOption(item)}
        return
      }

      if (!isSelectorOption(option))
        {return}

      selectorMatchedNodes.set(option.selector, new Set())
    }

    for (const configure of options) {
      collectSelectorOption(configure.prev)
      collectSelectorOption(configure.next)
    }

    type Scope = {
      upper: Scope
      prevNode: ASTNode | null
    } | null

    let scopeInfo: Scope = null

    /**
     * Processes to enter to new scope.
     * This manages the current previous statement.
     *
     * @private
     */
    function enterScope(): void {
      scopeInfo = {
        upper: scopeInfo,
        prevNode: null,
      }
    }

    /**
     * Processes to exit from the current scope.
     *
     * @private
     */
    function exitScope(): void {
      if (scopeInfo)
        {scopeInfo = scopeInfo.upper}
    }

    /**
     * Checks whether the given node matches the given type.
     * @param node The statement node to check.
     * @param type The statement type to check.
     * @returns `true` if the statement node matched the type.
     * @private
     */
    function match(node: ASTNode, type: StatementOption): boolean {
      let innerStatementNode = node

      while (innerStatementNode.type === 'LabeledStatement')
        {innerStatementNode = innerStatementNode.body}

      if (Array.isArray(type))
        {return type.some(match.bind(null, innerStatementNode))}

      if (isSelectorOption(type)) {
        const matchedNodes = selectorMatchedNodes.get(type.selector)
        if (!matchedNodes?.has(innerStatementNode))
          {return false}

        const lineMode = type.lineMode

        if (lineMode === 'singleline')
          {return isSingleLine(innerStatementNode)}
        else if (lineMode === 'multiline')
          {return !isSingleLine(innerStatementNode)}

        return true
      }
      const statementType = StatementTypes[type]
      if (statementType === undefined) {
        throw new Error(`Padding rule invariant: unsupported statement type ${type}`)
      }
      return statementType.test(innerStatementNode, sourceCode)
    }

    /**
     * Finds the last matched configure from options.
     * @param prevNode The previous statement to match.
     * @param nextNode The current statement to match.
     * @returns The tester of the last matched configure.
     * @private
     */
    function getPaddingType(
      prevNode: ASTNode,
      nextNode: ASTNode,
    ): (typeof PaddingTypes)[keyof typeof PaddingTypes] {
      for (let i = options.length - 1; i >= 0; --i) {
        const configure = options[i]
        if (configure === undefined)
          {throw new Error('Padding rule invariant: configuration entry is missing')}
        if (
          match(prevNode, configure.prev)
          && match(nextNode, configure.next)
        ) {
          return PaddingTypes[configure.blankLine]
        }
      }
      return PaddingTypes.any
    }

    /**
     * Gets padding line sequences between the given 2 statements.
     * Comments are separators of the padding line sequences.
     * @param prevNode The previous statement to count.
     * @param nextNode The current statement to count.
     * @returns The array of token pairs.
     * @private
     */
    function getPaddingLineSequences(
      prevNode: ASTNode,
      nextNode: ASTNode,
    ): [Token, Token][] {
      const pairs: [Token, Token][] = []
      let prevToken: Token = getActualLastToken(prevNode, sourceCode)!

      if (nextNode.loc.start.line - prevToken.loc.end.line >= 2) {
        do {
          const token: Token = sourceCode.getTokenAfter(prevToken, {
            includeComments: true,
          })!

          if (token.loc.start.line - prevToken.loc.end.line >= 2)
            {pairs.push([prevToken, token])}

          prevToken = token
        } while (prevToken.range[0] < nextNode.range[0])
      }

      return pairs
    }

    /**
     * Verify padding lines between the given node and the previous node.
     * @param node The node to verify.
     *
     * @private
     */
    function verify(node: ASTNode): void {
      if (
        !node.parent
        || ![
          'BlockStatement',
          'Program',
          'StaticBlock',
          'SwitchCase',
          'SwitchStatement',
          'TSInterfaceBody',
          'TSModuleBlock',
          'TSTypeLiteral',
        ].includes(node.parent.type)
      ) {
        return
      }

      // Save this node as the current previous statement.
      const prevNode = scopeInfo!.prevNode

      // Verify.
      if (prevNode)
        {pendingPairs.push({ prevNode, nextNode: node })}

      scopeInfo!.prevNode = node
    }

    function verifyPendingPairs(): void {
      for (const { prevNode, nextNode } of pendingPairs) {
        const type = getPaddingType(prevNode, nextNode)
        const paddingLines = getPaddingLineSequences(prevNode, nextNode)

        type.verify(context, prevNode, nextNode, paddingLines)
      }
    }

    /**
     * Verify padding lines between the given node and the previous node.
     * Then process to enter to new scope.
     * @param node The node to verify.
     *
     * @private
     */
    function verifyThenEnterScope(node: ASTNode): void {
      verify(node)
      enterScope()
    }

    const selectorMatchListeners = Object.fromEntries(
      Array.from(selectorMatchedNodes.keys(), selector => [
        selector,
        (node: ASTNode): void => {
          selectorMatchedNodes.get(selector)?.add(node)
        },
      ]),
    )

    return {
      'Program': enterScope,
      'Program:exit': () => {
        verifyPendingPairs()
        exitScope()
      },
      'BlockStatement': enterScope,
      'BlockStatement:exit': exitScope,
      'SwitchStatement': enterScope,
      'SwitchStatement:exit': exitScope,
      'SwitchCase': verifyThenEnterScope,
      'SwitchCase:exit': exitScope,
      'StaticBlock': enterScope,
      'StaticBlock:exit': exitScope,

      'TSInterfaceBody': enterScope,
      'TSInterfaceBody:exit': exitScope,
      'TSModuleBlock': enterScope,
      'TSModuleBlock:exit': exitScope,
      'TSTypeLiteral': enterScope,
      'TSTypeLiteral:exit': exitScope,
      'TSDeclareFunction': verifyThenEnterScope,
      'TSDeclareFunction:exit': exitScope,
      'TSMethodSignature': verifyThenEnterScope,
      'TSMethodSignature:exit': exitScope,

      ':statement': verify,
      ...selectorMatchListeners,
    }
  },
}
}
