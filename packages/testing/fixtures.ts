export const menu = [
  ["Пепперони", "Пикантные колбаски, моцарелла и томатный соус", 2390],
  ["Маргарита", "Сочные томаты, свежий базилик и моцарелла", 1890],
  ["Четыре сыра", "Пармезан, дорблю, чеддер и моцарелла", 2690],
  ["Грибная", "Шампиньоны, красный лук и сливочный соус", 2190],
  ["Барбекю", "Курица, лук и дымный соус барбекю", 2590],
  ["Гавайская", "Ветчина, ананасы и нежная моцарелла", 2490],
  ["Овощная", "Сладкий перец, маслины и черри", 2090],
  ["Дьявола", "Острая салями, чили и пармезан", 2790],
] as const;
export function art(i: number) {
  let seed = i + 1;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const spots = (n: number, radius: number, draw: (k: number) => string) =>
    Array.from({ length: n }, (_, k) => {
      const a = k * 2.4 + i,
        d = radius * Math.sqrt((k + 0.3) / n);
      return (
        '<g transform="translate(' +
        Math.cos(a) * d +
        " " +
        Math.sin(a) * d +
        ") rotate(" +
        360 * r() +
        ')">' +
        draw(k) +
        "</g>"
      );
    }).join("");
  return Buffer.from(`<svg width="640" height="640" viewBox="-320 -320 640 640" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="c"><stop offset=".83" stop-color="#b55517"/><stop offset=".935" stop-color="#ffbf5d"/><stop offset="1" stop-color="#a54112"/></radialGradient></defs>
<circle r="309" fill="url(#c)"/>${spots(1100, 303, () => '<ellipse rx="' + (2 + r() * 8) + '" ry="3" fill="#792805" opacity=".29"/>')}
<circle r="266" fill="#be3714"/><circle r="253" fill="#ffca63"/>
${spots(410, 242, () => '<ellipse rx="' + (6 + r() * 25) + '" ry="12" opacity=".65" fill="' + (r() > 0.33 ? "#fff1ae" : "#eb8827") + '"/>')}
${spots(19, 222, (k) => (i === 3 ? '<path d="M-39 0a39 34 0 0 1 78 0H10V28H-10V0Z" fill="#efd6ae" stroke="#75432e" stroke-width="6"/>' : i === 2 || i === 5 || i === 4 ? '<rect x="-28" y="-25" width="56" height="50" rx="8" fill="' + (i === 2 ? "#fff6d5" : i === 4 ? "#b15b2a" : k % 2 ? "#ffdc37" : "#ef9380") + '"/>' : '<circle r="38" fill="#9c2012"/><circle r="34" fill="#de3c1b"/>' + spots(12, 27, () => '<circle r="4" fill="#ff9460"/>')))}
${spots(14, 230, () => (i === 6 || i === 7 ? '<circle r="17" stroke="#352325" stroke-width="10" fill="none"/>' : '<path d="M0 26Q-36 -6 0 -29Q37 0 0 26" fill="#41822f"/><path d="M0 26V-22" stroke="#99b53f" stroke-width="3"/>'))}
${spots(250, 260, () => '<ellipse rx="2" ry="5" fill="#562e14" opacity=".6"/>')}</svg>`);
}
