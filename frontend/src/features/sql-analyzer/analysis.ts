import { ParserRuleContext, TerminalNode, type Token } from 'antlr4ng'
import * as mysql from 'dt-sql-parser/dist/lib/mysql/MySqlParser'
import * as pg from 'dt-sql-parser/dist/lib/postgresql/PostgreSqlParser'
import { MySQL } from 'dt-sql-parser/dist/parser/mysql'
import { PostgreSQL } from 'dt-sql-parser/dist/parser/postgresql'
import { queryLimit, type AnalysisRequest, type AnalysisResult, type Finding } from './types'

const comparisonOperators = new Set(['=', '<>', '!=', '<', '>', '<=', '>=', '<=>'])
const columnFunctions = new Set(['LOWER', 'UPPER', 'DATE'])

function parseQuery({ sql, dialect }: AnalysisRequest) {
  let error: { startLine: number; startColumn: number } | undefined
  const parser = dialect === 'mysql' ? new MySQL() : new PostgreSQL()
  let input = sql
  if (parser instanceof MySQL && sql.includes('?')) {
    // This grammar lacks prepared-statement markers. Keep offsets intact using a
    // same-length literal, and replace only lexer tokens outside strings and comments.
    const markers = parser.createLexer(sql, () => {}).getAllTokens().filter((token) => token.text === '?')
    if (markers.length) {
      const characters = Array.from(sql)
      for (const marker of markers) characters[marker.start] = '0'
      input = characters.join('')
    }
  }
  const tree = parser.parse(input, (issue) => { error ??= issue })
  return { tree, error }
}

function queryStatements(tree: mysql.ProgramContext | pg.ProgramContext) {
  if (tree instanceof mysql.ProgramContext) {
    return tree.singleStatement().flatMap((node) => {
      const statement = node.sqlStatement()
      return statement ? [statement] : []
    })
  }
  return tree.singleStmt().map((node) => node.stmt())
}

function isSelect(statement: mysql.SqlStatementContext | pg.StmtContext) {
  if (statement instanceof pg.StmtContext) return Boolean(statement.selectStmt())
  const dml = statement.dmlStatement()
  return Boolean(dml?.selectStatement() || dml?.setOperations() || dml?.parenthesizedQuery())
}

function isExistsProjection(node: ParserRuleContext) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent instanceof mysql.ExistsExpressionAtomContext) return true
    if (parent instanceof pg.SelectWithParensContext) {
      return parent.parent instanceof pg.PrimaryExpressionContext && Boolean(parent.parent.KW_EXISTS())
    }
    if (
      parent instanceof pg.CommonTableExprContext ||
      parent instanceof mysql.CommonTableExpressionsContext ||
      parent instanceof mysql.SubqueryTableItemContext ||
      parent instanceof mysql.SubqueryExpressionAtomContext
    ) return false
  }
  return false
}

function unwrapExpression(node: ParserRuleContext | null | undefined) {
  let expression = node
  while (expression?.children?.length === 1 && expression.children[0] instanceof ParserRuleContext) {
    expression = expression.children[0]
  }
  return expression
}

function isColumn(node: ParserRuleContext | null | undefined) {
  if (node?.start && node.stop === node.start && /^`(?:[^`]|``)+`$/.test(node.start.text ?? '')) {
    return true
  }
  // PostgreSQL's grammar also accepts some string literals in identifier positions.
  const first = node?.start?.type
  if (first === pg.PostgreSqlParser.StringConstant || first === pg.PostgreSqlParser.EscapeStringConstant ||
      first === pg.PostgreSqlParser.UnicodeEscapeStringConstant || first === pg.PostgreSqlParser.BeginDollarStringConstant) return false
  // Keep the column context before following single-child grammar wrappers into identifiers.
  let expression = node
  while (expression) {
    if (
      expression instanceof pg.ColumnNameContext ||
      expression instanceof pg.ColumnNamePathContext ||
      expression instanceof mysql.ColumnNameExpressionAtomContext
    ) return true
    const child = expression.children?.[0]
    if (expression.children?.length !== 1 || !(child instanceof ParserRuleContext)) return false
    expression = child
  }
  return false
}

function columnWrapper(node: ParserRuleContext | null) {
  const expression = unwrapExpression(node)
  if (expression instanceof pg.FuncApplicationContext) {
    const name = expression.functionName().getText().toUpperCase()
    const args = expression.funcArgList()?.funcArgExpr() ?? []
    return columnFunctions.has(name) && args.length === 1 && isColumn(args[0]) ? name : null
  }
  if (expression instanceof mysql.ScalarFunctionCallContext || expression instanceof mysql.UdfFunctionCallContext) {
    const nameNode = expression instanceof mysql.ScalarFunctionCallContext
      ? expression.scalarFunctionName()
      : expression.functionName()
    const name = nameNode.getText().toUpperCase()
    const args = expression.functionArgs()?.functionArg() ?? []
    return columnFunctions.has(name) && args.length === 1 && isColumn(args[0]) ? name : null
  }
  if (expression instanceof pg.PrimaryExpressionContext && expression.TYPECAST()) {
    return isColumn(expression.primaryExpression(0)) ? 'CAST' : null
  }
  if (expression instanceof pg.FuncExprCommonSubExprContext && expression.KW_CAST()) {
    return isColumn(expression.expression(0)) ? 'CAST' : null
  }
  if (expression instanceof mysql.DataTypeFunctionCallContext && expression.KW_CAST()) {
    return isColumn(expression.expression()) ? 'CAST' : null
  }
  return null
}

function isLeadingWildcard(pattern: string, escape: string | undefined, dialect: AnalysisRequest['dialect']) {
  const startsWithPercent = /^'%[\s\S]*'$/.test(pattern) ||
    (dialect === 'mysql' && pattern.startsWith('"%') && pattern.endsWith('"'))
  if (!startsWithPercent) return false
  // An expression used as the ESCAPE character needs evaluation to know what % means.
  if (escape === undefined) return true
  const literal = /^'([^'\\]*)'$/.exec(escape)
  return literal !== null && literal[1] !== '%'
}

function utf16Offsets(sql: string) {
  // ANTLR indexes Unicode code points. The editor and String.slice use UTF-16 offsets.
  const offsets = [0]
  let position = 0
  for (const character of sql) {
    position += character.length
    offsets.push(position)
  }
  return offsets
}

export function analyzeSql(request: AnalysisRequest): AnalysisResult {
  const { sql, dialect } = request
  if (sql.length > queryLimit) {
    return { status: 'too-long', message: 'Shorten the query to 50,000 characters or fewer.' }
  }
  if (!sql.trim()) return { status: 'blank', message: 'Paste a SELECT query to analyze.' }

  const { tree, error } = parseQuery(request)
  if (error) {
    return {
      status: 'syntax',
      message: `Could not parse the query near line ${error.startLine}, column ${error.startColumn}. Check the syntax and selected dialect.`,
    }
  }
  const statements = queryStatements(tree)
  if (!statements.length) return { status: 'blank', message: 'Paste a SELECT query to analyze.' }
  if (statements.length > 1) return { status: 'multiple', message: 'Analyze one SQL statement at a time.' }
  const [statement] = statements
  const unsupported: AnalysisResult = {
    status: 'unsupported',
    message: 'This tool analyzes SELECT queries, including SELECT queries with read-only CTEs.',
  }
  if (!isSelect(statement)) return unsupported

  const findings: Finding[] = []
  const offsets = utf16Offsets(sql)

  function add(details: Omit<Finding, 'range'>, first: Token | null, last: Token | null) {
    if (!first || !last) return
    findings.push({ ...details, range: { start: offsets[first.start], end: offsets[last.stop + 1] } })
  }

  function checkOffset(value: ParserRuleContext | null | undefined, keyword?: TerminalNode | null) {
    if (!value || !/^\d+$/.test(value.getText()) || Number(value.getText()) < 1000) return
    add({
      rule: 'large-offset',
      title: 'Large pagination offset',
      explanation: 'The database may have to process many rows before returning this page.',
      suggestion: 'If the results have a stable, unique sort order, fetch the next page using the last row’s sort key. This example assumes an ascending, unique id.',
      example: 'WHERE id > 12345\nORDER BY id\nLIMIT 25',
    }, keyword?.symbol ?? value.start, value.stop)
  }

  function checkLike(
    predicate: ParserRuleContext,
    pattern: ParserRuleContext | null | undefined,
    escape: string | undefined,
    start: Token | null,
  ) {
    // Match the literal node only. Concatenations and placeholders have unknown values.
    const literal = unwrapExpression(pattern)
    if (!literal?.start || literal.start !== literal.stop) return
    if (!isLeadingWildcard(literal.getText(), escape, dialect)) return
    add({
      rule: 'leading-wildcard',
      title: 'Leading wildcard in LIKE',
      explanation: 'A leading % can keep an ordinary B-tree index from narrowing the search by prefix.',
      suggestion: 'Use a prefix pattern such as priority% if it meets the search requirement. For substring matching, review indexing options for that search in your database.',
    }, start, predicate.stop)
  }

  function checkWrapper(operand: ParserRuleContext | null, operator: string) {
    if (!operand) return
    const wrapper = columnWrapper(operand)
    if (!wrapper) return
    const dateEquality = wrapper === 'DATE' && operator === '='
    add({
      rule: 'wrapped-column',
      title: `${wrapper} applied to a filtered column`,
      explanation: 'Comparing a transformed column can limit use of an index on the original column.',
      suggestion: dateEquality
        ? 'For a timestamp column, compare the original value with a start-inclusive, end-exclusive range. Use the same time zone as the original date conversion.'
        : 'If an equivalent predicate can compare the original column directly, try that form. For a recurring expression, consider an index on the expression where supported.',
      example: dateEquality
        ? "placed_at >= '2026-01-15 00:00:00'\nAND placed_at < '2026-01-16 00:00:00'"
        : undefined,
    }, operand.start, operand.stop)
  }

  function addCrossJoin(first: Token | null, last: Token | null) {
    add({
      rule: 'cross-join',
      title: 'Explicit CROSS JOIN',
      explanation: 'A cross join can produce every pair of rows from the two inputs.',
      suggestion: 'If the inputs should match on a key, use a join condition that expresses the relationship.',
      example: 'INNER JOIN customers AS c ON c.id = o.customer_id',
    }, first, last)
  }

  const pending = [{ node: statement as ParserRuleContext, inWhere: false }]
  while (pending.length) {
    const { node, inWhere } = pending.pop()!
    if (
      node instanceof pg.IntoClauseContext || node instanceof mysql.IntoClauseContext ||
      (node instanceof pg.CommonTableExprContext && !node.preParableStmt().selectStmt())
    ) return unsupported

    if (
      (node instanceof pg.TableAllColumnsContext || node instanceof mysql.TableAllColumnsContext ||
        node instanceof mysql.PureAllColumnsContext) && !isExistsProjection(node)
    ) {
      add({
        rule: 'wildcard',
        title: 'Wildcard projection',
        explanation: 'Returning every column can read or transfer more data than the caller needs.',
        suggestion: 'List the columns the caller needs.',
        example: 'SELECT id, placed_at',
      }, node.start, node.stop)
    }

    if (node instanceof mysql.InnerJoinContext && node.KW_CROSS() && !node.joinSpec().length) {
      addCrossJoin(node.start, node.KW_JOIN().symbol)
    }
    if (node instanceof pg.TableRefContext) {
      const children = node.children ?? []
      children.forEach((child, index) => {
        const following = children[index + 1]
        if (child instanceof TerminalNode && child.symbol.type === pg.PostgreSqlParser.KW_CROSS &&
            following instanceof TerminalNode && following.symbol.type === pg.PostgreSqlParser.KW_JOIN) {
          addCrossJoin(child.symbol, following.symbol)
        }
      })
    }

    if (node instanceof mysql.LimitClauseContext) checkOffset(node._offset, node.KW_OFFSET())
    if (node instanceof pg.OffsetClauseContext) {
      checkOffset(node.expression() ?? node.selectFetchFirstValue(), node.KW_OFFSET())
    }

    if (node instanceof mysql.LikePredicateContext && !node.KW_NOT()) {
      checkLike(node, node.predicate(1), node.STRING_LITERAL()?.getText(), node.start)
      if (inWhere) checkWrapper(node.predicate(0), 'LIKE')
    }
    if (node instanceof pg.PredicatedContext) {
      const predicate = node.predicate()
      if (predicate instanceof pg.LikeContext && predicate.KW_LIKE() && !predicate.KW_NOT()) {
        checkLike(predicate, predicate._pattern, predicate._escape?.getText(), node.start)
        if (inWhere) checkWrapper(node.valueExpression(), 'LIKE')
      }
    }
    if (inWhere && node instanceof mysql.BinaryComparisonPredicateContext && comparisonOperators.has(node.comparisonOperator().getText())) {
      for (const operand of node.predicate()) checkWrapper(operand, node.comparisonOperator().getText())
    }
    if (inWhere && node instanceof pg.PrimaryExpressionContext) {
      const operator = node.mathOp()?.getText()
      if (operator && comparisonOperators.has(operator)) {
        for (const operand of node.primaryExpression()) checkWrapper(operand, operator)
      }
    }

    const startsQuery = node instanceof mysql.QuerySpecificationContext || node instanceof pg.SimpleSelectContext
    for (const child of node.children ?? []) {
      if (!(child instanceof ParserRuleContext)) continue
      const startsWhere = node instanceof pg.WhereClauseContext ||
        (node instanceof mysql.FromClauseContext && child === node.expression())
      pending.push({ node: child, inWhere: startsWhere || (inWhere && !startsQuery) })
    }
  }

  findings.sort((left, right) => left.range.start - right.range.start || left.range.end - right.range.end)
  return { status: 'success', findings }
}
