// Medidores dibujados con Cairo: anillo, barra y columna del gráfico.
import Cairo from "cairo";
import St from "gi://St";

const BRAND = ["#7542E5", "#E31587", "#FF7139"];
const COLORS = {
  dark: { normal: "#A58BFF", normal2: "#80EBFF", warn: "#FFBD4F", crit: "#FF6A88", track: [1, 1, 1, 0.1] },
  light: { normal: "#5B4BDB", normal2: "#0090ED", warn: "#D97706", crit: "#E22850", track: [0.36, 0.29, 0.86, 0.12] },
};

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

function gradient(x0, y0, x1, y1, stops) {
  const g = new Cairo.LinearGradient(x0, y0, x1, y1);
  stops.forEach((hex, i) => g.addColorStopRGBA(i / (stops.length - 1), ...rgb(hex), 1));
  return g;
}

function area(props, draw) {
  const a = new St.DrawingArea(props);
  a.connect("repaint", () => {
    const cr = a.get_context();
    const [w, h] = a.get_surface_size();
    draw(cr, w, h, St.ThemeContext.get_for_stage(global.stage).scale_factor);
    cr.$dispose();
  });
  return a;
}

function roundedRect(cr, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  cr.newSubPath();
  cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
  cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  cr.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  cr.closePath();
}

export function ring(percent, level, light) {
  const c = COLORS[light ? "light" : "dark"];
  return area({ style_class: "claude-usage-ring" }, (cr, w, h, scale) => {
    const line = 10 * scale;
    const radius = (Math.min(w, h) - line) / 2;
    cr.setLineWidth(line);
    cr.setSourceRGBA(...c.track);
    cr.arc(w / 2, h / 2, radius, 0, 2 * Math.PI);
    cr.stroke();
    if (percent <= 0) return;
    if (level === "normal") cr.setSource(gradient(w, 0, 0, h, BRAND));
    else cr.setSourceRGBA(...rgb(c[level]), 1);
    cr.setLineCap(Cairo.LineCap.ROUND);
    cr.arc(w / 2, h / 2, radius, -Math.PI / 2, -Math.PI / 2 + (2 * Math.PI * percent) / 100);
    cr.stroke();
  });
}

export function bar(percent, level, light, height) {
  const c = COLORS[light ? "light" : "dark"];
  return area({ style: `height: ${height}px;`, x_expand: true }, (cr, w, h) => {
    roundedRect(cr, 0, 0, w, h, h / 2);
    cr.clip();
    cr.setSourceRGBA(...c.track);
    cr.paint();
    if (percent <= 0) return;
    const filled = (w * percent) / 100;
    if (level === "normal") cr.setSource(gradient(0, 0, filled, 0, [c.normal, c.normal2]));
    else cr.setSourceRGBA(...rgb(c[level]), 1);
    roundedRect(cr, 0, 0, filled, h, h / 2);
    cr.fill();
  });
}

/** Columna de un día; `percent` null = sin datos (rayado). */
export function column(percent, level, isToday, light) {
  const c = COLORS[light ? "light" : "dark"];
  return area({ style_class: "claude-usage-column", x_expand: true }, (cr, w, h, scale) => {
    roundedRect(cr, 0, 0, w, h, 8 * scale);
    cr.clip();
    cr.setSourceRGBA(...c.track);
    if (percent === null) {
      cr.setLineWidth(3 * scale);
      for (let x = -h; x < w; x += 8 * scale) {
        cr.moveTo(x, h);
        cr.lineTo(x + h, 0);
      }
      cr.stroke();
      return;
    }
    cr.paint();
    const filled = (h * Math.max(4, percent)) / 100;
    if (isToday && level === "normal") cr.setSource(gradient(0, h - filled, w, h, BRAND));
    else cr.setSourceRGBA(...rgb(c[level]), isToday ? 1 : 0.55);
    cr.rectangle(0, h - filled, w, filled);
    cr.fill();
  });
}
