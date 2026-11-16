// A small well-formedness checker for SVG text: balanced tags, unique ids with the expected
// prefix, and every url(#…) pointing at a real id.

import assert from "node:assert/strict";

export function checkSvg(svg, prefix) {
  const stack = [];
  const tagRe = /<\/?([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g;
  let m;
  while ((m = tagRe.exec(svg))) {
    const [whole, name, , selfClose] = m;
    if (whole.startsWith("</")) {
      assert.equal(stack.pop(), name, `closing </${name}> matches its opening tag`);
    } else if (!selfClose) {
      stack.push(name);
    }
  }
  assert.deepEqual(stack, [], "all tags closed");
  assert.ok(svg.trim().startsWith("<svg"), "starts with <svg>");
  const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]);
  assert.equal(new Set(ids).size, ids.length, "ids are unique");
  for (const id of ids) assert.ok(id.startsWith(prefix), `id ${id} starts with ${prefix}`);
  for (const [, ref] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(ref), `url(#${ref}) exists`);
}
