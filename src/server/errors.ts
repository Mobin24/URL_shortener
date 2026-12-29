import { STATUS_CODES } from "node:http";
import { DrizzleQueryError } from "drizzle-orm/errors";
import type {
  FastifyBaseLogger,
  FastifyError,
  FastifyReply,
  FastifyRequest,
} from "fastify";
import pg from "pg";

/** An error whose message is meant for the client. */
export class HttpError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

// Connection failures, too many connections, shutdowns and cancelled queries.
const UNAVAILABLE_CODES = /^(08|53|57)/;

function isUnavailable({ cause }: DrizzleQueryError): boolean {
  // Any other cause means that PostgreSQL never answered.
  return cause instanceof pg.DatabaseError
    ? UNAVAILABLE_CODES.test(cause.code ?? "")
    : true;
}

/** Leaves out the message, parameters and detail, which can hold user data. */
function describeQueryError({ query, cause }: DrizzleQueryError) {
  if (!(cause instanceof pg.DatabaseError)) return { query, err: cause };
  const { code, table, column, constraint } = cause;
  return { query, code, table, column, constraint };
}

/** Logs a failure and returns whether the database was unavailable. */
export function logQueryError(log: FastifyBaseLogger, error: unknown): boolean {
  if (!(error instanceof DrizzleQueryError)) {
    log.error({ err: error }, "unexpected error");
    return false;
  }
  const unavailable = isUnavailable(error);
  if (unavailable) {
    log.warn(describeQueryError(error), "database is not available");
  } else {
    log.error(describeQueryError(error), "query failed");
  }
  return unavailable;
}

function send(reply: FastifyReply, statusCode: number, message: string) {
  return reply.code(statusCode).send({
    statusCode,
    error: STATUS_CODES[statusCode] ?? "Error",
    message,
  });
}

export function handleError(
  error: FastifyError | HttpError | DrizzleQueryError,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  if (error instanceof DrizzleQueryError) {
    return logQueryError(request.log, error)
      ? send(reply, 503, "The database is not available. Try again soon.")
      : send(reply, 500, "Something went wrong");
  }

  const { statusCode = 500 } = error;
  if (statusCode < 500) return send(reply, statusCode, error.message);

  request.log.error({ err: error }, "request failed");
  return send(reply, 500, "Something went wrong");
}
