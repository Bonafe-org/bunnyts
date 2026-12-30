/** Exercise: answer with the right status using the response helpers. */
import type { Exercise } from "../types"

const starter = `import {Bunny, noContent, notFound, ok} from '@bunnyts/core';

const notes = new Map([
  ['1', {id: '1', text: 'Read the routing guide'}],
  ['2', {id: '2', text: 'Try the playground'}]
]);

export default new Bunny()
  .get('/notes', () => ok([...notes.values()]))
  // 1. A note that does not exist is a 404 with code "note_not_found".
  .get('/notes/:id', ({params}) => ok(notes.get(params.id)));
// 2. Add DELETE /notes/:id to the chain above. It removes the note and answers 204 with no body,
//    or the same 404 when there is nothing to remove.
`

const solution = `import {Bunny, noContent, notFound, ok} from '@bunnyts/core';

const notes = new Map([
  ['1', {id: '1', text: 'Read the routing guide'}],
  ['2', {id: '2', text: 'Try the playground'}]
]);

export default new Bunny()
  .get('/notes', () => ok([...notes.values()]))
  .get('/notes/:id', ({params}) => {
    const note = notes.get(params.id);
    return note ? ok(note) : notFound({code: 'note_not_found'});
  })
  .delete('/notes/:id', ({params}) => {
    return notes.delete(params.id) ? noContent() : notFound({code: 'note_not_found'});
  });
`

export const responses: Exercise = {
  starter: { entry: "src/app.ts", files: { "src/app.ts": starter } },
  solution: { entry: "src/app.ts", files: { "src/app.ts": solution } },
  checks: [
    {
      label: "GET /notes/1 answers 200 with the note",
      request: { method: "GET", path: "/notes/1", headers: {} },
      expect: { status: 200, json: { id: "1", text: "Read the routing guide" } },
    },
    {
      label: 'GET /notes/9 answers 404 with code "note_not_found"',
      request: { method: "GET", path: "/notes/9", headers: {} },
      expect: { status: 404, json: { code: "note_not_found" } },
    },
    {
      label: "DELETE /notes/1 answers 204",
      request: { method: "DELETE", path: "/notes/1", headers: {} },
      expect: { status: 204 },
    },
    {
      label: "The note is gone afterwards",
      request: { method: "GET", path: "/notes", headers: {} },
      expect: { status: 200, json: [{ id: "2" }] },
    },
    {
      label: "Deleting it a second time answers 404",
      request: { method: "DELETE", path: "/notes/1", headers: {} },
      expect: { status: 404, json: { code: "note_not_found" } },
    },
  ],
}
