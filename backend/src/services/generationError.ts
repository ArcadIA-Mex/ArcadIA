/** A generation request that can't produce a result. `body` is the JSON the HTTP route returns, unchanged. */
export class GenerationError extends Error {
  constructor(readonly status: 400 | 404 | 422, readonly body: { error: string } & Record<string, unknown>) {
    super(body.error)
    this.name = 'GenerationError'
  }
}
