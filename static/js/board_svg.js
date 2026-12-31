/**
 * Hand-drawn Fountain-Pen Ink SVG Pieces & 8x8 Board Grid for Chess & Checkers
 * Uses CSS classes (.piece-white / .piece-black) so both Light and Dark vintage themes look crisp!
 */

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

export function createBoard8Svg() {
  const size = 384;
  const step = size / 8;
  const svg = svgEl("svg", {
    viewBox: `0 0 ${size} ${size}`,
    class: "sudoku-svg-lines",
    fill: "none",
    "stroke-linecap": "round",
  });
  for (let i = 0; i <= 8; i++) {
    const isOuter = i === 0 || i === 8;
    const pos = Math.max(1.5, Math.min(size - 1.5, i * step));
    const wobble = ((i * 29) % 5) - 2;
    svg.appendChild(
      svgEl("path", {
        d: `M 1.5 ${pos} Q ${size / 2} ${(pos + wobble * 0.45).toFixed(1)} ${size - 1.5} ${pos}`,
        stroke: isOuter ? "currentColor" : "rgba(22, 34, 62, 0.45)",
        "stroke-width": isOuter ? "2.6" : "1.15",
      })
    );
    svg.appendChild(
      svgEl("path", {
        d: `M ${pos} 1.5 Q ${(pos - wobble * 0.45).toFixed(1)} ${size / 2} ${pos} ${size - 1.5}`,
        stroke: isOuter ? "currentColor" : "rgba(22, 34, 62, 0.45)",
        "stroke-width": isOuter ? "2.6" : "1.15",
      })
    );
  }
  return svg;
}

export function createChessPieceSvg(code, size = 38) {
  const color = code[0] === "w" ? "white" : "black";
  const type = code[1];
  const svg = svgEl("svg", {
    viewBox: "0 0 46 46",
    width: size,
    height: size,
    class: `chess-piece-svg is-${color}`,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });

  const add = (tag, attrs) => svg.appendChild(svgEl(tag, attrs));

  if (type === "P") {
    // Pawn
    add("path", { class: "piece-body", d: "M13 38 L33 38 L31 33 L15 33 Z" });
    add("path", { class: "piece-body", d: "M17 33 C18 27, 19 24, 18 21 L28 21 C27 24, 28 27, 29 33 Z" });
    add("circle", { class: "piece-body", cx: 23, cy: 15, r: 6.2 });
    add("path", { class: "piece-detail", d: "M17 22 L29 22" });
  } else if (type === "R") {
    // Rook
    add("path", { class: "piece-body", d: "M11 39 L35 39 L33 34 L13 34 Z" });
    add("path", { class: "piece-body", d: "M15 34 L16 18 L30 18 L31 34 Z" });
    add("path", {
      class: "piece-body",
      d: "M12 18 L12 10 L17 10 L17 13 L21 13 L21 10 L25 10 L25 13 L29 13 L29 10 L34 10 L34 18 Z",
    });
    add("path", { class: "piece-detail", d: "M16 21 L30 21 M15 31 L31 31" });
  } else if (type === "N") {
    // Knight
    add("path", { class: "piece-body", d: "M11 39 L35 39 L33 34 L13 34 Z" });
    add("path", {
      class: "piece-body",
      d: "M15 34 C16 27, 17 23, 21 19 C16 21, 13 22, 11 19 C10 15, 14 11, 19 9 C21 6, 24 5, 26 7 C26 9, 29 9, 32 13 C36 18, 35 27, 32 34 Z",
    });
    add("circle", { class: "piece-accent", cx: 18.5, cy: 14, r: 1.5 });
    add("path", { class: "piece-detail", d: "M27 13 C31 18, 31 25, 29 31" });
  } else if (type === "B") {
    // Bishop
    add("path", { class: "piece-body", d: "M11 39 L35 39 L33 34 L13 34 Z" });
    add("path", { class: "piece-body", d: "M16 34 C17 27, 17 25, 15 21 C15 15, 20 11, 23 9 C26 11, 31 15, 31 21 C29 25, 29 27, 30 34 Z" });
    add("circle", { class: "piece-body", cx: 23, cy: 6.5, r: 2.6 });
    add("path", { class: "piece-detail", d: "M23 14 L23 22 M19.5 18 L26.5 18 M17 28 L29 28" });
  } else if (type === "Q") {
    // Queen
    add("path", { class: "piece-body", d: "M10 39 L36 39 L34 34 L12 34 Z" });
    add("path", {
      class: "piece-body",
      d: "M13 34 L9 15 L17 23 L23 11 L29 23 L37 15 L33 34 Z",
    });
    add("circle", { class: "piece-body", cx: 9, cy: 13, r: 2.2 });
    add("circle", { class: "piece-body", cx: 23, cy: 9, r: 2.4 });
    add("circle", { class: "piece-body", cx: 37, cy: 13, r: 2.2 });
    add("path", { class: "piece-detail", d: "M14 29 L32 29" });
  } else if (type === "K") {
    // King
    add("path", { class: "piece-body", d: "M10 39 L36 39 L34 34 L12 34 Z" });
    add("path", {
      class: "piece-body",
      d: "M14 34 C12 26, 11 19, 16 17 C19 16, 21 18, 23 20 C25 18, 27 16, 30 17 C35 19, 34 26, 32 34 Z",
    });
    add("path", { class: "piece-cross", d: "M23 6 L23 16 M18.5 10.5 L27.5 10.5" });
    add("path", { class: "piece-detail", d: "M15 29 L31 29" });
  }

  return svg;
}

export function createCheckerPieceSvg(code, size = 38) {
  const isWhite = code === "w" || code === "W";
  const isKing = code === "W" || code === "B";
  const svg = svgEl("svg", {
    viewBox: "0 0 46 46",
    width: size,
    height: size,
    class: `checker-piece-svg is-${isWhite ? "white" : "black"}`,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });

  // Hand-drawn vintage checker disc
  svg.appendChild(
    svgEl("path", {
      class: "piece-body",
      d: "M 23 6 C 34 6, 40 13, 40 23 C 40 34, 33 40, 23 40 C 12 40, 6 33, 6 23 C 6 12, 13 6, 23 6 Z",
    })
  );
  svg.appendChild(
    svgEl("circle", {
      class: "piece-detail",
      cx: 23,
      cy: 23,
      r: 11.5,
      fill: "none",
    })
  );

  if (isKing) {
    // Hand-drawn crown for Damka (King)
    svg.appendChild(
      svgEl("path", {
        class: "piece-crown",
        d: "M 14 28 L 13 18 L 18.5 22.5 L 23 15 L 27.5 22.5 L 33 18 L 32 28 Z",
      })
    );
  } else {
    svg.appendChild(
      svgEl("circle", {
        class: "piece-detail",
        cx: 23,
        cy: 23,
        r: 5.5,
        fill: "none",
      })
    );
  }

  return svg;
}
