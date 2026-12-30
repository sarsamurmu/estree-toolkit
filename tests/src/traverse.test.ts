import { NodePath, traverse, builders as b } from '<project>'
import { getNodeValidationEnabled } from '<project>/builders'

test('basic traversal', () => {
  const ast = {
    type: 'Program',
    sourceType: 'module',
    body: [
      {
        type: 'ExpressionStatement',
        expression: {
          type: 'AssignmentExpression',
          left: {
            type: 'Identifier',
            name: 'a'
          },
          operator: '=',
          right: {
            type: 'ArrayExpression',
            elements: [
              {
                type: 'Identifier',
                name: 'b'
              },
              {
                type: 'Identifier',
                name: 'c'
              }
            ]
          }
        }
      }
    ]
  } as const
  const state = {}

  const mockFn = jest.fn<void, [NodePath, any]>()
  traverse(ast, {
    ArrayExpression: mockFn,
    AssignmentExpression: mockFn,
    ExpressionStatement: mockFn,
    Identifier: mockFn,
    Program: mockFn,
  }, state)

  const visitStack = [
    ast,
    ast.body[0],
    ast.body[0].expression,
    ast.body[0].expression.left,
    ast.body[0].expression.right,
    ast.body[0].expression.right.elements[0],
    ast.body[0].expression.right.elements[1]
  ]
  for (let i = 0; i < mockFn.mock.calls.length; i++) {
    const callArgs = mockFn.mock.calls[i]
    expect(callArgs[0].node).toBe(visitStack[i])
    expect(callArgs[1]).toBe(state)
  }
})

describe('visitor expansion', () => {
  test('pipe separated visitors', () => {
    const ast = {
      type: 'Program',
      sourceType: 'module',
      body: [
        {
          type: 'ExpressionStatement',
          expression: {
            type: 'ArrayExpression',
            elements: [
              {
                type: 'Identifier',
                name: 'a'
              },
              {
                type: 'Identifier',
                name: 'b'
              }
            ]
          }
        }
      ]
    } as const
    const state = {}

    const mockFn1 = jest.fn<void, [NodePath, any]>()
    const mockFn2 = jest.fn<void, [NodePath, any]>()
    traverse(ast, {
      ['Program|Identifier' as any]: mockFn1,
      comp: {
        'Program|Identifier': mockFn2
      }
    }, state)

    const toMatch = [
      ast,
      ast.body[0].expression.elements[0],
      ast.body[0].expression.elements[1]
    ]
    for (let i = 0; i < mockFn1.mock.calls.length; i++) {
      const callArgs = mockFn1.mock.calls[i]
      expect(callArgs[0].node).toBe(toMatch[i])
      expect(callArgs[1]).toBe(state)
    }
    for (let i = 0; i < mockFn2.mock.calls.length; i++) {
      const callArgs = mockFn2.mock.calls[i]
      expect(callArgs[0].node).toBe(toMatch[i])
      expect(callArgs[1]).toBe(state)
    }
  })

  test('aliases', () => {
    const ast = {
      type: 'Program',
      sourceType: 'module',
      body: [
        {
          type: 'ClassDeclaration',
          id: {
            type: 'Identifier',
            name: 'x'
          },
          superClass: null,
          decorators: [],
          body: {
            type: 'ClassBody',
            body: []
          }
        },
        {
          type: 'ExpressionStatement',
          expression: {
            type: 'ClassExpression',
            id: null,
            superClass: null,
            decorators: [],
            body: {
              type: 'ClassBody',
              body: []
            }
          }
        }
      ]
    } as const
    const state = {}

    const mockFn = jest.fn<void, [NodePath, any]>()
    traverse(ast, {
      Class: mockFn,
    }, state)

    for (let i = 0; i < mockFn.mock.calls.length; i++) {
      const callArgs = mockFn.mock.calls[i]
      expect(callArgs[0].type).toMatch(/Class(Expression|Declaration)/)
      expect(callArgs[1]).toBe(state)
    }
  })

  test('overwrite visitor', () => {
    const ast = {
      type: 'Program',
      sourceType: 'module',
      body: []
    }

    const mockFn1 = jest.fn<void, [NodePath]>()
    const mockFn2 = jest.fn<void, [NodePath]>()
    const mockFn3 = jest.fn<void, [NodePath]>()
    traverse(ast, {
      Program: mockFn1,
      ['Program|1' as any]: mockFn2,
      ['Program|2' as any]: mockFn3,
    })

    expect(mockFn3).toHaveBeenCalledTimes(1)
    expect(mockFn1).toHaveBeenCalledTimes(0)
    expect(mockFn2).toHaveBeenCalledTimes(0)
  })

  test('`comp` should have less priority', () => {
    const ast = {
      type: 'Program',
      sourceType: 'module',
      body: []
    }

    const mockFn1 = jest.fn<void, [NodePath]>()
    const mockFn2 = jest.fn<void, [NodePath]>()

    traverse(ast, {
      Program: mockFn1,
      comp: {
        'Program|Identifier': mockFn2
      }
    })

    expect(mockFn1).toHaveBeenCalledTimes(1)
    expect(mockFn2).toHaveBeenCalledTimes(0)
  })
})

test('enter/leave object', () => {
  const ast = {
    type: 'Program',
    sourceType: 'module',
    body: []
  }
  const state = {}

  const enterFn = jest.fn<void, [NodePath, any]>()
  const leaveFn = jest.fn<void, [NodePath, any]>()
  traverse(ast, {
    Program: {
      enter: enterFn,
      leave: leaveFn
    }
  }, state)

  expect(enterFn).toHaveBeenCalledTimes(1)
  expect(leaveFn).toHaveBeenCalledTimes(1)
  expect(enterFn.mock.calls[0][0].node).toBe(ast)
  expect(enterFn.mock.calls[0][1]).toBe(state)
  expect(leaveFn.mock.calls[0][0].node).toBe(ast)
  expect(leaveFn.mock.calls[0][1]).toBe(state)
})

test('does not visit removed paths', () => {
  const ast = {
    type: 'IfStatement',
    test: {
      type: 'Literal',
      value: 0
    },
    consequent: {
      type: 'ExpressionStatement',
      expression: {
        type: 'Literal',
        value: 1
      }
    },
    alternate: {
      type: 'ExpressionStatement',
      expression: {
        type: 'Identifier',
        name: 'y'
      }
    }
  }
  const mockFn = jest.fn()

  traverse(ast, {
    IfStatement(path) {
      path.get('alternate').remove()
    },
    Identifier: mockFn
  })

  expect(mockFn).toHaveBeenCalledTimes(0)
})

describe('does not visit detached children after replacing or removing an ancestor', () => {
  const makeProgram = () => ({
    type: 'Program',
    sourceType: 'script',
    body: [
      {
        type: 'ExpressionStatement',
        expression: {
          type: 'MemberExpression',
          computed: false,
          optional: false,
          object: { type: 'Identifier', name: 'oldObject' },
          property: { type: 'Identifier', name: 'oldProperty' }
        }
      },
      {
        type: 'ExpressionStatement',
        expression: { type: 'Identifier', name: 'liveSibling' }
      }
    ]
  })

  test('path.replaceWith in enter skips old children and visits replacement', () => {
    const ast = makeProgram()
    const visits: string[] = []

    traverse(ast, {
      MemberExpression(path) {
        path.replaceWith({ type: 'Identifier', name: 'replacement' })
      },
      Identifier(path) {
        visits.push(path.node.name)
      }
    })

    expect(visits).toEqual(['replacement', 'liveSibling'])
  })

  test('path.remove in enter skips old children and visits live sibling', () => {
    const ast = makeProgram()
    const visits: string[] = []

    traverse(ast, {
      MemberExpression(path) {
        path.remove()
      },
      Identifier(path) {
        visits.push(path.node.name)
      }
    })

    expect(visits).toEqual(['liveSibling'])
  })

  test('path.parentPath.remove in enter skips detached descendants and visits live sibling', () => {
    const ast = makeProgram()
    const visits: string[] = []

    traverse(ast, {
      MemberExpression(path) {
        path.parentPath.remove()
      },
      Identifier(path) {
        visits.push(path.node.name)
      }
    })

    expect(visits).toEqual(['liveSibling'])
  })

  test('path.parentPath.replaceWithMultiple in enter skips detached descendants and visits replacements', () => {
    const ast = makeProgram()
    const visits: string[] = []

    traverse(ast, {
      MemberExpression(path) {
        path.parentPath.replaceWithMultiple([
          { type: 'ExpressionStatement', expression: { type: 'Identifier', name: 'first' } },
          { type: 'ExpressionStatement', expression: { type: 'Identifier', name: 'second' } }
        ])
      },
      Identifier(path) {
        visits.push(path.node.name)
      }
    })

    expect(visits).toEqual(['first', 'second', 'liveSibling'])
  })
})

describe('stopping traversal does not traverse', () => {
  test('keyed children', () => {
    const ast = {
      type: 'ArrayExpression',
      elements: [
        {
          type: 'Literal',
          value: 1
        },
        {
          type: 'Literal',
          value: 2
        }
      ]
    }
    const mockFn = jest.fn()

    traverse(ast, {
      ArrayExpression() {
        this.stop()
      },
      Literal: mockFn
    })

    expect(mockFn).toHaveBeenCalledTimes(0)
  })

  test('siblings', () => {
    const ast = {
      type: 'ArrayExpression',
      elements: [
        {
          type: 'Literal',
          value: 1
        },
        {
          type: 'Identifier',
          name: 'x'
        }
      ]
    }
    const mockFn = jest.fn()

    traverse(ast, {
      Literal() {
        this.stop()
      },
      Identifier: mockFn
    })

    expect(mockFn).toHaveBeenCalledTimes(0)
  })

  test('keyed siblings', () => {
    const ast = {
      type: 'ConditionalExpression',
      test: {
        type: 'Literal',
        value: true
      },
      consequent: {
        type: 'Literal',
        value: 0
      },
      alternate: {
        type: 'Identifier',
        name: 'x'
      }
    }
    const mockFn = jest.fn()

    traverse(ast, {
      Literal() {
        this.stop()
      },
      Identifier: mockFn
    })

    expect(mockFn).toHaveBeenCalledTimes(0)
  })

  test('on leave fn', () => {
    const ast = {
      type: 'ConditionalExpression',
      test: {
        type: 'Literal',
        value: true
      },
      consequent: {
        type: 'Literal',
        value: 0
      },
      alternate: {
        type: 'Identifier',
        name: 'x'
      }
    }
    const mockFn = jest.fn()

    traverse(ast, {
      Literal: {
        leave() {
          this.stop()
        }
      },
      Identifier: mockFn
    })

    expect(mockFn).toHaveBeenCalledTimes(0)
  })

  test('newly added nodes', () => {
    const ast = {
      type: 'ArrayExpression',
      elements: [
        {
          type: 'Literal',
          value: 1
        },
      ]
    }
    const mockFn = jest.fn()

    traverse(ast, {
      Literal(path) {
        if (path.node.value === 1) {
          path.insertAfter([
            {
              type: 'Literal',
              value: 2
            },
            {
              type: 'Identifier',
              name: 'x'
            }
          ])
        }

        if (path.node.value === 2) this.stop()
      },
      Identifier: mockFn
    })

    expect(mockFn).toHaveBeenCalledTimes(0)
  })

  test('unSkipped nodes', () => {
    const ast = {
      type: 'ArrayExpression',
      elements: [
        {
          type: 'Literal',
          value: 1
        },
        {
          type: 'Identifier',
          name: 'x'
        },
        {
          type: 'Literal',
          value: 2
        },
      ]
    }
    const mockFn = jest.fn()

    traverse(ast, {
      ArrayExpression(path) {
        const elements = path.get('elements')
        elements[0].skip()
        elements[1].skip()
      },
      Literal(path) {
        if (path.node.value === 2) {
          path.getSibling(0).unSkip()
          path.getSibling(1).unSkip()
        }

        if (path.node.value === 1) this.stop()
      },
      Identifier: mockFn
    })

    expect(mockFn).toHaveBeenCalledTimes(0)
  })
})

test('enabling/disabling node validation and restoring node validation state', () => {
  const ast = {
    type: 'Program',
    sourceType: 'module',
    body: []
  }

  const wasValidationEnabled = getNodeValidationEnabled()

  traverse(ast, {
    $: { validateNodes: false },
    Program(p) {
      expect(() => b.identifier(null)).not.toThrow()

      traverse(p.node, {
        $: { validateNodes: true },
        Program() {
          expect(() => b.identifier(null)).toThrow()
        }
      })

      expect(() => b.identifier(null)).not.toThrow()
    }
  })

  expect(getNodeValidationEnabled()).toBe(wasValidationEnabled)
})
