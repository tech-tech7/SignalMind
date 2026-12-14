// Original vector illustrations. No vendor markings or dimensional claims.
const seq = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('')
const rect = (x, y, w, h, c, r = 0, stroke = 'none', sw = 1) =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" rx="' +
  r +
  '" fill="' +
  c +
  '" stroke="' +
  stroke +
  '" stroke-width="' +
  sw +
  '"/>'
const dot = (x, y, r, c, stroke = 'none', sw = 1) =>
  '<circle cx="' +
  x +
  '" cy="' +
  y +
  '" r="' +
  r +
  '" fill="' +
  c +
  '" stroke="' +
  stroke +
  '" stroke-width="' +
  sw +
  '"/>'
const path = (d, fill, stroke = 'none', w = 1) =>
  '<path d="' + d + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + w + '"/>'
const grad = (name, colors, dir = '') =>
  '<linearGradient id="' +
  name +
  '" ' +
  dir +
  '>' +
  colors
    .split(' ')
    .map((c, i, a) => '<stop offset="' + i / (a.length - 1) + '" stop-color="#' + c + '"/>')
    .join('') +
  '</linearGradient>'
const v = 'x2="0" y2="1"'
const def =
  '<defs>' +
  grad('metal', '16191e 474c53 929aa2 43474e 22252c 111317 292c31') +
  grad('silver', '34383d b9c5cc ffffff bfc7ce 696e76 414449 9fa7b2') +
  grad('face', '4f5561 343943 242831 191c22', v) +
  grad('edge', '252830 0d0f14 161a20', v) +
  grad('body', '515660 323640 292d35 23272e 191c21 31353b') +
  grad('glass', '293946 0d1219', v) +
  grad('cone', '101116 393d42 1f2227', v) +
  '<radialGradient id="sphere" cx=".35" cy=".22" r=".78"><stop stop-color="white"/><stop offset=".44" stop-color="#a9afb4"/><stop offset=".85" stop-color="#4b5058"/><stop offset="1" stop-color="#1c2026"/></radialGradient><radialGradient id="woofer"><stop stop-color="#08090b"/><stop offset=".65" stop-color="#24272b"/><stop offset=".85" stop-color="#3c4147"/><stop offset=".94" stop-color="#0e1014"/></radialGradient><pattern id="mesh" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><path d="M0 0H3V3" fill="none" stroke="#15171a" stroke-width="1.65"/></pattern><pattern id="grill" width="3.4" height="3.4" patternUnits="userSpaceOnUse"><circle cx="1.7" cy="1.7" r="1.25" fill="#010204"/></pattern></defs>'
const face = 'url(#face)',
  metal = 'url(#metal)',
  silver = 'url(#silver)',
  edge = 'url(#edge)',
  body = 'url(#body)',
  cone = 'url(#cone)',
  black = '#090b0f'
const cyan = '#32c0cf',
  orange = '#f98a47',
  mint = '#69e2a3'
const screw = (x, y) =>
  dot(x, y, 1.7, '#111318', '#626672', 0.5) +
  path('M' + (x - 0.9) + ' ' + (y + 0.5) + 'l2 -1', 'none', '#777', 0.6)
function mic(condenser) {
  return (
    '<g transform="translate(110 75) rotate(53) scale(.97)">' +
    (condenser
      ? rect(-25, -82, 50, 85, silver, 15) +
        rect(-23, -80, 46, 80, 'url(#mesh)', 14) +
        rect(-2, -82, 4, 75, silver)
      : path('M-17 -40 L-14 83 L14 83 L17 -40Z', metal, black) +
        rect(-12, 76, 24, 12, black, 3) +
        rect(-11, 80, 22, 4, metal) +
        rect(-12, 72, 24, 2, '#798089')) +
    (condenser
      ? rect(-25, -16, 50, 87, metal, 4) +
        rect(-23, 52, 46, 3, silver) +
        rect(-12, 71, 24, 11, metal)
      : path('M-23 -47L-17 9Q0 12 17 9L23 -47Z', metal, black) +
        rect(-19, -17, 38, 5, edge) +
        rect(-19, -19, 38, 2, silver) +
        dot(0, -56, 32, 'url(#sphere)', '#12151a') +
        dot(0, -56, 31, 'url(#mesh)') +
        rect(-33, -56, 66, 5.5, silver, 1, '#43454b') +
        rect(-24, -34, 48, 8, metal, 1) +
        rect(-23, -31, 46, 2, '#0d0e10')) +
    rect(-5, 1, 10, 24, '#0c0e12', 3, '#626773', 0.6) +
    rect(-3.5, 4, 7, 11, face, 1) +
    rect(-2, 7, 4, 1, '#aebac3') +
    '</g>'
  )
}
function mixer() {
  let colors = [
    '#5ae4e0',
    '#60e4ae',
    '#4cacf2',
    '#5fb7f1',
    '#aa8bf6',
    '#be8ae9',
    '#f2b77c',
    '#fba450',
  ]
  return (
    '<g transform="translate(0 2)">' +
    path('M15 7H205L220 130V141L213 148H7L0 141V130Z', edge, '#070809', 2) +
    path('M15 5H205L219 132Q219 137 214 137H6Q0 137 1 132Z', face, '#6d747e', 1.4) +
    path('M15 6L1 131L8 136L21 6M205 6L219 131L212 136L199 6', black) +
    seq(8, (i) => {
      const x = 21 + i * 15.4
      return (
        '<g transform="translate(' +
        x +
        ' 10) skewX(' +
        (-5 + i * 0.7) +
        ')">' +
        rect(0, 0, 14, 121, i % 2 ? '#272b30' : '#343940', 1) +
        seq(4, (j) => {
          const y = j * 10 + 4
          return (
            dot(7, y + 1, 4, black) +
            dot(7, y - 1, 3.7, body, ['#bbbbc4', cyan, '#62a4f0', orange][j], 1) +
            rect(6, y - 5, 1.2, 3, '#ddd')
          )
        }) +
        rect(2, 42, 4, 4, mint, 0.8) +
        rect(8, 42, 4, 4, black, 0.8) +
        rect(1, 49, 12, 6, colors[i], 1) +
        rect(3, 51, 7, 1, black) +
        rect(3, 53, 4, 0.5, black) +
        rect(2, 58, 10, 4, face, 1, '#101216') +
        rect(2, 64, 10, 4, i === 1 ? '#fa765d' : black, 1) +
        rect(6, 73, 2.5, 37, black) +
        seq(
          10,
          (j) =>
            rect(1, 74 + j * 3.8, j % 3 ? 2 : 3, 0.55, '#b9bcbf') +
            rect(11, 74 + j * 3.8, 2, 2.2, j < 2 ? '#6e572e' : j < 4 ? '#738761' : mint),
        ) +
        rect(1, 77 + ((i * 13) % 21), 12, 12, black, 1) +
        rect(1, 75 + ((i * 13) % 21), 12, 11, '#b9c2cb', 1) +
        rect(1, 80 + ((i * 13) % 21), 12, 1.5, '#333640') +
        rect(2, 113, 10, 5, colors[i], 1) +
        '</g>'
      )
    }).replaceAll('url(#body)', 'url(#body)') +
    rect(146, 11, 51, 45, black, 2, '#777e89', 0.6) +
    rect(149, 14, 45, 39, 'url(#glass)') +
    rect(150, 16, 43, 3, '#25859e') +
    seq(
      7,
      (i) =>
        rect(151 + i * 6, 22, 4, 4, colors[i]) +
        rect(152 + i * 6, 28, 2, 17, '#20424f') +
        rect(152 + i * 6, 30 + (i % 3) * 3, 2, 13 - (i % 3) * 3, mint) +
        rect(151 + i * 6, 47, 4, 3, '#21a6c2'),
    ) +
    seq(8, (i) => dot(150 + i * 6.5, 61, 2.5, metal, black)) +
    seq(12, (i) =>
      rect(
        149 + (i % 4) * 7,
        70 + Math.floor(i / 4) * 7,
        5,
        4,
        [black, '#fc813e', '#8199a4'][i % 3],
        1,
      ),
    ) +
    dot(191, 80, 11, metal, black, 2) +
    dot(191, 80, 7, face) +
    rect(190, 71, 2, 5, '#bbb') +
    seq(
      4,
      (i) =>
        rect(151 + i * 14, 96, 3, 33, black) +
        rect(147 + i * 14, 102 + (i % 2) * 10, 11, 10, i === 3 ? '#f58954' : '#c5ccd0', 1) +
        rect(147 + i * 14, 106 + (i % 2) * 10, 11, 1, black),
    ) +
    rect(7, 138, 206, 1, '#42454b') +
    screw(18, 141) +
    screw(202, 141) +
    '</g>'
  )
}
function speaker(kind) {
  const mon = kind === 'monitor',
    sub = kind === 'sub'
  return (
    '<g transform="translate(9 0)">' +
    path('M49 9L73 1L150 8Q154 8 154 15V132L126 149L52 144Z', body, '#0a0b0d', 2) +
    path('M130 15L152 10V132L128 146Z', edge, '#393c42') +
    path('M136 38L148 35V77L136 82Z', black, '#373a41') +
    path('M139 46L144 44V71L139 73Z', face) +
    '<g transform="translate(47 7) skewY(4)">' +
    rect(0, 0, 84, 135, body, 7, '#6f737b', 1) +
    rect(4, 4, 76, 126, edge, 5, '#0d1014', 2) +
    (sub
      ? ''
      : rect(10, 11, 64, 40, black, 7, '#434953', 1) +
        path('M13 14L35 24L50 24L71 14L70 46L50 36H35L13 46Z', cone) +
        dot(42, 30, 11, black, '#45484a') +
        dot(42, 30, 7, body)) +
    dot(42, sub ? 68 : 87, 35, 'url(#woofer)', black, 2) +
    dot(42, sub ? 68 : 87, 14, cone, black) +
    (mon ? '' : rect(4, 4, 76, 126, 'url(#grill)', 5)) +
    rect(36, 117, 13, 8, '#1c2027', 1, '#70767b', 0.7) +
    rect(39, 120, 7, 1.5, '#c1c8d0') +
    dot(42, 128, 1.25, mint) +
    screw(7, 7) +
    screw(76, 7) +
    screw(7, 127) +
    screw(76, 127) +
    '</g></g>'
  )
}
function laptop() {
  return (
    '<g transform="translate(1 4)">' +
    path('M27 12Q26 6 33 6H188Q193 6 193 12L190 115H30Z', black, '#8e959e', 2) +
    rect(34, 13, 152, 95, '#252937') +
    rect(35, 14, 150, 8, '#525865') +
    rect(78, 15, 62, 6, black) +
    rect(84, 17, 19, 2, cyan) +
    rect(115, 17, 12, 2, mint) +
    seq(6, (i) => {
      const c = [cyan, '#579df9', '#ae8bff', '#dc80ea', '#f69d61', mint][i],
        y = 25 + i * 13.5
      return (
        rect(36, y, 24, 12, '#343c48') +
        rect(36, y, 2, 12, c) +
        rect(39, y + 2, 12, 1, '#ccc') +
        rect(40, y + 6, 5, 3, c) +
        rect(62, y, 103, 12, c + '33') +
        seq(80, (k) => {
          const h = 2 + Math.sin(k * 2.28 + i) * Math.sin(k * 0.31) * 7
          return rect(63 + k * 1.26, y + 6 - Math.abs(h) / 2, 1, Math.abs(h), c)
        }) +
        rect(168, y, 16, 10, '#151b20')
      )
    }) +
    rect(115, 22, 1, 84, '#eee') +
    seq(3, (i) => rect(169 + i * 5, 44 + i * 8, 3, 55 - i * 8, mint)) +
    path('M30 115H190L215 134Q215 139 206 139H13Q5 139 5 134Z', silver, '#353941') +
    path('M35 116H185L198 128H22Z', edge) +
    seq(34, (i) => rect(31 + (i % 17) * 9, 117 + Math.floor(i / 17) * 5, 8, 4, '#444650')) +
    rect(85, 129, 51, 5, '#9b9da3', 2) +
    rect(8, 134, 204, 1, '#484b50') +
    '</g>'
  )
}
function rack(kind) {
  const amp = kind === 'amp',
    box = ['interface', 'box', 'media', 'scope'].includes(kind)
  return (
    '<g transform="translate(0 4)">' +
    path('M5 57L36 33H185L215 57V112H5Z', face, '#121318') +
    rect(6, 57, 208, 56, body, 4, '#777e83') +
    rect(11, 60, 198, 50, edge, 3) +
    (amp
      ? seq(
          18,
          (i) =>
            rect(18 + i * 3, 64, 1.6, 42, '#060708') + rect(148 + i * 3, 64, 1.6, 42, '#060708'),
        )
      : seq(
          4,
          (i) =>
            dot(29 + i * 22, 85, 9, metal, '#7a828c') +
            dot(29 + i * 22, 85, 6, black) +
            dot(29 + i * 22, 85, 3, face),
        )) +
    rect(amp ? 91 : 111, 73, amp ? 38 : 42, 22, '#0c3643', 1, black, 2) +
    seq(5, (i) => rect((amp ? 94 : 114) + i * 6, 78 + (i % 3) * 3, 4, 14 - (i % 3) * 3, cyan)) +
    [amp ? 79 : 169, amp ? 141 : 193]
      .map(
        (x) =>
          dot(x, 84, box ? 11 : 9, metal, black, 2) +
          rect(x, 75, 1, 6, 'white') +
          dot(x, 101, 1.5, mint),
      )
      .join('') +
    screw(10, 64) +
    screw(210, 64) +
    '</g>'
  )
}
const drawn = {
  mic: mic(false),
  condenser: mic(true),
  laptop: laptop(),
  mixer: mixer(),
  ceiling: dot(110, 75, 68, '#b2b6bd') + dot(110, 75, 56, 'url(#grill)', '#555'),
}
export function art(key) {
  return (
    'data:image/svg+xml;charset=UTF-8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 152">' +
        def +
        (drawn[key] || (['speaker', 'sub', 'monitor'].includes(key) ? speaker(key) : rack(key))) +
        '</svg>',
    )
  )
}
