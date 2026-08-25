/** Bindings and secrets the worker runs with. See wrangler.jsonc. */
export interface Env {
  /** Shared with the app, which signs the tickets this worker verifies. */
  COLLAB_SECRET: string;
  /** The deployed app, which rooms are seeded from. No trailing slash. */
  APP_URL: string;

  COLLAB_ROOM: DurableObjectNamespace;
  PRESENCE_ROOM: DurableObjectNamespace;
  VIEW_COUNTER: DurableObjectNamespace;
}
