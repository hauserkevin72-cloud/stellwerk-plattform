/** Gleisnummer, wie Reisende und LeiDis sie nennen: G12 ist Gleis 12, sonst zählt die letzte Ziffer (202 ist Gleis 2). */
export const gleisnummer = (id: string) => /^G\d+$/.test(id) ? id.slice(1) : id.slice(-1);
