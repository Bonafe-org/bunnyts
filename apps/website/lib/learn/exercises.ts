/** Every interactive lesson's exercise, by lesson id. */
import { errors } from "./lessons/errors"
import { firstRoute } from "./lessons/first-route"
import { middleware } from "./lessons/middleware"
import { openapi } from "./lessons/openapi"
import { responses } from "./lessons/responses"
import { validation } from "./lessons/validation"
import type { Exercise } from "./types"

export const EXERCISES: Readonly<Record<string, Exercise>> = {
  "first-route": firstRoute,
  responses,
  validation,
  middleware,
  errors,
  openapi,
}
