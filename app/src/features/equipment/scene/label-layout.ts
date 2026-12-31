/* Schilder am 3D-Rad so setzen, dass sie sich nicht verdecken. */

export interface LabelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const GAP = 4;

const overlaps = (a: LabelBox, b: LabelBox) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height + GAP && b.y < a.y + a.height + GAP;

/** Neue y-Werte in der Reihenfolge der Eingabe; ausgewichen wird nach oben. */
export function stackLabels(boxes: readonly LabelBox[]): number[] {
  const order = boxes.map((_, index) => index).sort((a, b) => boxes[b].y - boxes[a].y);
  const placed: LabelBox[] = [];
  const tops = boxes.map((box) => box.y);
  for (const index of order) {
    let box = boxes[index];
    let hit = placed.find((other) => overlaps(box, other));
    while (hit) {
      box = { ...box, y: hit.y - box.height - GAP };
      hit = placed.find((other) => overlaps(box, other));
    }
    placed.push(box);
    tops[index] = box.y;
  }
  return tops;
}
