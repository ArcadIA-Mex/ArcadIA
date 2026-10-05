import type { Context } from 'hono'
import { DatabaseError, withTransaction } from './runtime'

/** Keep related writes atomic, including handlers that return an error response. */
export function atomicRoute(handler: (c: Context<any>) => Promise<Response>) {
  return async (c: Context<any>) => {
    try {
      return await withTransaction(async () => {
        const response = await handler(c)
        if (response.status >= 400) throw response
        return response
      })
    } catch (error) {
      if (error instanceof Response) return error
      if (error instanceof DatabaseError && error.sqlstate === '23505') {
        return c.json({ error: 'El registro ya existe.' }, 409)
      }
      throw error
    }
  }
}
