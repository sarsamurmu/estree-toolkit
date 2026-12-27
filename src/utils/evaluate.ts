import { NodePath, NodePathT } from '../nodepath'
import { assertNever, NodeT } from '../helpers'

const evaluateBinaryExpr = (left: any, right: any, operator: NodeT<'BinaryExpression'>['operator']) => {
  switch (operator) {
    case '==':  return left == right // eslint-disable-line eqeqeq
    case '!=':  return left != right // eslint-disable-line eqeqeq
    case '===': return left === right
    case '!==': return left !== right
    case '<':   return left < right
    case '<=':  return left <= right
    case '>':   return left > right
    case '>=':  return left >= right
    case '<<':  return left << right
    case '>>':  return left >> right
    case '>>>': return left >>> right
    case '+':   return left + right
    case '-':   return left - right
    case '*':   return left * right
    case '/':   return left / right
    case '%':   return left % right
    case '**':  return left ** right
    case '|':   return left | right
    case '^':   return left ^ right
    case '&':   return left & right
    case 'in':  return left in right

    case 'instanceof': return
    /* istanbul ignore next */
    default: assertNever(operator)
  }
}

// A logical expression can have a known truthiness without a known value.
type EvaluationResult = { value: unknown } | { truthy: boolean }

const truthiness = (result: EvaluationResult | undefined): boolean | undefined => {
  if (result != null) return 'value' in result ? !!result.value : result.truthy
}

class Evaluator {
  private cache = new Map<NodePath, EvaluationResult | undefined>()

  // Callers that need an exact value cannot use a truthiness-only result.
  getEvaluated(path: NodePath): { value: unknown } | undefined {
    const result = this.getResult(path)
    if (result != null && 'value' in result) return result
  }

  getResult(path: NodePath): EvaluationResult | undefined {
    /* istanbul ignore if */
    if (this.cache.has(path)) {
      const cachedResult = this.cache.get(path)
      return cachedResult!
    } else {
      const result = this.evaluate(path)
      this.cache.set(path, result)
      return result
    }
  }

  evaluate(path: NodePath): EvaluationResult | undefined {
    switch (/* istanbul ignore next */ path.node?.type) {
      case 'Identifier':
        if (path.node.name === 'undefined') return { value: undefined }
        break

      case 'Literal':
        return { value: path.node.value }

      case 'BinaryExpression': {
        const aPath = path as NodePathT<'BinaryExpression'>
        const left = this.getEvaluated(aPath.get('left'))
        if (left == null) return
        const right = this.getEvaluated(aPath.get('right'))
        if (right == null) return

        const value = evaluateBinaryExpr(left.value, right.value, aPath.node!.operator)
        if (value == null) return

        return { value }
      }

      case 'UnaryExpression': {
        const aPath = path as NodePathT<'UnaryExpression'>
        const arg = this.getResult(aPath.get('argument'))
        if (arg == null) return

        const operator = aPath.node!.operator
        if (operator === '!') return { value: !truthiness(arg) }
        if (operator === 'void') return { value: undefined }
        if (!('value' in arg)) return

        const argVal = arg.value as any

        switch (operator) {
          case '+':
            return { value: +argVal }
          case '-':
            return { value: -argVal }
          case '~':
            return { value: ~argVal }
          case 'typeof':
            return { value: typeof argVal }
          case 'delete': break
          /* istanbul ignore next */
          default: assertNever(operator)
        }

        break
      }

      case 'LogicalExpression': {
        const aPath = path as NodePathT<'LogicalExpression'>
        const operator = aPath.node!.operator
        const left = this.getResult(aPath.get('left'))

        if (operator === '??') {
          if (left == null) return
          if ('value' in left) {
            return left.value == null ? this.getResult(aPath.get('right')) : left
          }
          // A falsy value may or may not be nullish.
          if (left.truthy) return left
          if (truthiness(this.getResult(aPath.get('right'))) === false) return left
          return
        }

        const shortCircuitOn = operator === '||'
        if (left != null) {
          return truthiness(left) === shortCircuitOn ? left : this.getResult(aPath.get('right'))
        }

        // Both possible results are truthy for x || 1 and falsy for x && 0.
        if (truthiness(this.getResult(aPath.get('right'))) === shortCircuitOn) {
          return { truthy: shortCircuitOn }
        }
        break
      }

      case 'ObjectExpression': {
        const aPath = path as NodePathT<'ObjectExpression'>
        const object: Record<string, any> = {}
        const properties = aPath.get('properties')

        for (let i = 0; i < properties.length; i++) {
          const property = properties[i]

          if (property.type === 'Property') {
            /* istanbul ignore if: never going to happen, but just in case */
            if (property.node == null) return
            if (property.node.kind !== 'init') return

            const key = property.node.computed
              ? this.getEvaluated(property.get('key'))?.value as string
              : (property.node.key as NodeT<'Identifier'>).name
            
            if (key != null) {
              const value = this.getEvaluated(property.get('value'))
              if (value == null) return
              object[key] = value.value
            } else {
              return
            }
          } else /* istanbul ignore else */ if (property.type === 'SpreadElement') {
            const argument = this.getEvaluated(property.get('argument'))
            if (argument == null) return
            Object.assign(object, argument.value)
          } else {
            return
          }
        }

        return { value: object }
      }

      case 'ArrayExpression': {
        const aPath = path as NodePathT<'ArrayExpression'>
        const array = []
        const elements = aPath.get('elements')

        for (let i = 0; i < elements.length; i++) {
          const value = this.getEvaluated(elements[i])
          if (value == null) return
          array.push(value.value)
        }

        return { value: array }
      }

      case 'ConditionalExpression': {
        const aPath = path as NodePathT<'ConditionalExpression'>
        const test = truthiness(this.getResult(aPath.get('test')))
        if (test == null) return

        return this.getResult(aPath.get(test ? 'consequent' : 'alternate'))
      }
    }
  }
}

/**
 * Evaluates the given `path`.
 * @returns An object with property `value` if evaluation is successful, otherwise `undefined`
 */
export const evaluate = (path: NodePath): { value: unknown } | undefined => {
  return new Evaluator().getEvaluated(path)
}

/**
 * Evaluates the given path for truthiness
 * @returns `true` or `false` if the evaluation is successful, otherwise `undefined`
 */
export const evaluateTruthy = (path: NodePath): boolean | undefined => {
  return truthiness(new Evaluator().evaluate(path))
}
