// Vendored from ESLint Stylistic; see UPSTREAM.md and LICENSE in this directory.
import type { ESTree, SourceCode } from '@oxlint/plugins'
import {
  isClosingBraceToken,
  isFunction,
  isNotSemicolonToken,
  isParenthesized,
  isSingleLine,
  isTopLevelExpressionStatement,
  skipChainExpression,
} from './padding-line-ast.ts'

type ASTNode = ESTree.Node

const CJS_EXPORT = /^(?:module\s*\.\s*)?exports(?:\s*\.|\s*\[|$)/u
const CJS_IMPORT = /^require\(/u

type NodeTest = (
  node: ASTNode,
  sourceCode: SourceCode,
) => boolean

type NodeTestObject = {
  test: NodeTest
}

/**
 * Creates tester which check if a node starts with specific keyword with the
 * appropriate AST_NODE_TYPES.
 * @param keyword The keyword to test.
 * @returns the created tester.
 * @private
 */
function newKeywordTester(
  type: string | string[],
  keyword: string,
): NodeTestObject {
  return {
    test(node, sourceCode): boolean {
      const isSameKeyword = sourceCode.getFirstToken(node)?.value === keyword
      const isSameType = Array.isArray(type)
        ? type.includes(node.type)
        : type === node.type

      return isSameKeyword && isSameType
    },
  }
}

/**
 * Creates tester which check if a node is specific type.
 * @param type The node type to test.
 * @returns the created tester.
 * @private
 */
function newNodeTypeTester(type: string): NodeTestObject {
  return {
    test: (node): boolean => node.type === type,
  }
}

/**
 * Checks the given node is an expression statement of IIFE.
 * @param node The node to check.
 * @returns `true` if the node is an expression statement of IIFE.
 * @private
 */
function isIIFEStatement(node: ASTNode): boolean {
  if (node.type === 'ExpressionStatement') {
    let expression = skipChainExpression(node.expression)
    if (expression.type === 'UnaryExpression')
      {expression = skipChainExpression(expression.argument)}

    if (expression.type === 'CallExpression') {
      let node: ASTNode = expression.callee
      while (node.type === 'SequenceExpression') {
        const lastExpression = node.expressions.at(-1)
        if (lastExpression === undefined)
          {throw new Error('Padding rule invariant: sequence expression is empty')}
        node = lastExpression
      }

      return isFunction(node)
    }
  }
  return false
}

/**
 * Checks the given node is a CommonJS require statement
 * @param node The node to check.
 * @returns `true` if the node is a CommonJS require statement.
 * @private
 */
function isCJSRequire(node: ASTNode): boolean {
  if (node.type === 'VariableDeclaration') {
    const declaration = node.declarations[0]
    if (declaration?.init) {
      let call = declaration?.init
      while (call.type === 'MemberExpression')
        {call = call.object}

      if (
        call.type === 'CallExpression'
        && call.callee.type === 'Identifier'
      ) {
        return call.callee.name === 'require'
      }
    }
  }
  return false
}

/**
 * Checks whether the given node is a block-like statement.
 * This checks the last token of the node is the closing brace of a block.
 * @param sourceCode The source code to get tokens.
 * @param node The node to check.
 * @returns `true` if the node is a block-like statement.
 * @private
 */
function isBlockLikeStatement(
  node: ASTNode,
  sourceCode: SourceCode,
): boolean {
  // do-while with a block is a block-like statement.
  if (
    node.type === 'DoWhileStatement'
    && node.body.type === 'BlockStatement'
  ) {
    return true
  }

  /**
   * IIFE is a block-like statement specially from
   * JSCS#disallowPaddingNewLinesAfterBlocks.
   */
  if (isIIFEStatement(node))
    {return true}

  // Checks the last token is a closing brace of blocks.
  const lastToken = sourceCode.getLastToken(node, isNotSemicolonToken)
  const belongingNode
    = lastToken && isClosingBraceToken(lastToken)
      ? sourceCode.getNodeByRangeIndex(lastToken.range[0])
      : null

  return (
    !!belongingNode
    && (belongingNode.type === 'BlockStatement'
      || belongingNode.type === 'SwitchStatement')
  )
}

/**
 * Check whether the given node is a directive or not.
 * @param node The node to check.
 * @param sourceCode The source code object to get tokens.
 * @returns `true` if the node is a directive.
 */
function isDirective(
  node: ASTNode,
  sourceCode: SourceCode,
): boolean {
  return (
    isTopLevelExpressionStatement(node)
    && node.expression.type === 'Literal'
    && typeof node.expression.value === 'string'
    && !isParenthesized(node.expression, sourceCode)
  )
}

/**
 * Check whether the given node is a part of directive prologue or not.
 * @param node The node to check.
 * @param sourceCode The source code object to get tokens.
 * @returns `true` if the node is a part of directive prologue.
 */
function isDirectivePrologue(
  node: ASTNode,
  sourceCode: SourceCode,
): boolean {
  if (
    isDirective(node, sourceCode)
    && node.parent
    && 'body' in node.parent
    && Array.isArray(node.parent.body)
  ) {
    for (const sibling of node.parent.body) {
      if (sibling === node)
        {break}

      if (!isDirective(sibling, sourceCode))
        {return false}
    }
    return true
  }
  return false
}

/**
 * Checks the given node is a CommonJS export statement
 * @param node The node to check.
 * @returns `true` if the node is a CommonJS export statement.
 * @private
 */
function isCJSExport(node: ASTNode): boolean {
  if (node.type === 'ExpressionStatement') {
    const expression = node.expression
    if (expression.type === 'AssignmentExpression') {
      let left = expression.left
      if (left.type === 'MemberExpression') {
        while (left.object.type === 'MemberExpression')
          {left = left.object}

        return (
          left.object.type === 'Identifier'
          && (left.object.name === 'exports'
            || (left.object.name === 'module'
              && left.property.type === 'Identifier'
              && left.property.name === 'exports'))
        )
      }
    }
  }
  return false
}

/**
 * Check whether the given node is an expression
 * @param node The node to check.
 * @param sourceCode The source code object to get tokens.
 * @returns `true` if the node is an expression
 */
function isExpression(
  node: ASTNode,
  sourceCode: SourceCode,
): boolean {
  return (
    node.type === 'ExpressionStatement'
    && !isDirectivePrologue(node, sourceCode)
  )
}

const MaybeMultilineStatementType: Record<string, NodeTestObject> = {
  'block-like': { test: isBlockLikeStatement },
  'expression': { test: isExpression },
  'return': newKeywordTester('ReturnStatement', 'return'),
  'export': newKeywordTester(
    [
      'ExportAllDeclaration',
      'ExportDefaultDeclaration',
      'ExportNamedDeclaration',
    ],
    'export',
  ),
  'var': newKeywordTester('VariableDeclaration', 'var'),
  'let': newKeywordTester('VariableDeclaration', 'let'),
  'const': newKeywordTester('VariableDeclaration', 'const'),
  'using': {
    test: node => node.type === 'VariableDeclaration'
      && (node.kind === 'using' || node.kind === 'await using'),
  },
  'type': newKeywordTester('TSTypeAliasDeclaration', 'type'),
}

/**
 * Types of statements.
 * Those have `test` method to check it matches to the given statement.
 * @private
 */
export const StatementTypes: Record<string, NodeTestObject> = {
  '*': { test: (): boolean => true },
  'exports': { test: isCJSExport },
  'require': { test: isCJSRequire },
  'directive': { test: isDirectivePrologue },
  'iife': { test: isIIFEStatement },

  'block': newNodeTypeTester('BlockStatement'),
  'empty': newNodeTypeTester('EmptyStatement'),
  'function': newNodeTypeTester('FunctionDeclaration'),
  'ts-method': newNodeTypeTester('TSMethodSignature'),

  'break': newKeywordTester('BreakStatement', 'break'),
  'case': newKeywordTester('SwitchCase', 'case'),
  'class': newKeywordTester('ClassDeclaration', 'class'),
  'continue': newKeywordTester('ContinueStatement', 'continue'),
  'debugger': newKeywordTester('DebuggerStatement', 'debugger'),
  'default': newKeywordTester(
    ['SwitchCase', 'ExportDefaultDeclaration'],
    'default',
  ),
  'do': newKeywordTester('DoWhileStatement', 'do'),
  'for': newKeywordTester(
    [
      'ForStatement',
      'ForInStatement',
      'ForOfStatement',
    ],
    'for',
  ),
  'if': newKeywordTester('IfStatement', 'if'),
  'import': newKeywordTester('ImportDeclaration', 'import'),
  'switch': newKeywordTester('SwitchStatement', 'switch'),
  'throw': newKeywordTester('ThrowStatement', 'throw'),
  'try': newKeywordTester('TryStatement', 'try'),
  'while': newKeywordTester(
    ['WhileStatement', 'DoWhileStatement'],
    'while',
  ),
  'with': newKeywordTester('WithStatement', 'with'),

  'cjs-export': {
    test: (node, sourceCode) => node.type === 'ExpressionStatement'
      && node.expression.type === 'AssignmentExpression'
      && CJS_EXPORT.test(sourceCode.getText(node.expression.left)),
  },
  'cjs-import': {
    test: (node, sourceCode) => node.type === 'VariableDeclaration'
      && node.declarations.length > 0
      && node.declarations[0]?.init != null
      && CJS_IMPORT.test(sourceCode.getText(node.declarations[0].init)),
  },

  'enum': newKeywordTester(
    'TSEnumDeclaration',
    'enum',
  ),
  'interface': newKeywordTester(
    'TSInterfaceDeclaration',
    'interface',
  ),
  'function-overload': newNodeTypeTester('TSDeclareFunction'),
  ...Object.fromEntries(
    Object.entries(MaybeMultilineStatementType)
      .flatMap(([key, value]) => [
        [key, value],
        [
          `singleline-${key}`,
          {
            ...value,
            test: (node, sourceCode) => value.test(node, sourceCode) && isSingleLine(node),
          },
        ],
        [
          `multiline-${key}`,
          {
            ...value,
            test: (node, sourceCode) => value.test(node, sourceCode) && !isSingleLine(node),
          },
        ],
      ]),
  ),
}
