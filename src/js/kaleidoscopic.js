/** @format */

// The five shapes, each with its fixed colour
const shapes = [
  { type: 'circle', colour: '#FF4F79' },
  { type: 'square', colour: '#06D6A0' },
  { type: 'triangle', colour: '#FFD166' },
  { type: 'semicircle', colour: '#118AB2' },
  { type: 'bar', colour: '#8E5CF7' },
];

const triangleColour = '#221F20';
const duration = 200; // ms to move between layouts

// Everything is drawn on one canvas: the shapes are drawn once into a single
// triangle image, then that image is stamped onto the screen for every mirror
const canvas = $('.p-kaleidoscopic__canvas')[0];
const ctx = canvas.getContext('2d');

// The single triangle, drawn off screen
const tile = document.createElement('canvas');
const tileCtx = tile.getContext('2d');

// The shapes, drawn off screen so they only blend with each other
const shapeLayer = document.createElement('canvas');
const shapeCtx = shapeLayer.getContext('2d');

// Each tile overlaps its neighbours by this many px, which hides the seams
const bleed = 1;

let width, height, ratio, origin;
let mirrors = [];
let blendMode = 'multiply'; // How overlapping shapes mix, picked in the UI
let layout = []; // Empty until the first click, so the page starts blank

// Random number between min and max
function random(min, max) {
  return Math.random() * (max - min) + min;
}

/* Sizing
   ========================================================================== */

function resize() {
  ratio = window.devicePixelRatio || 1;

  // Grows gently with the screen: a fixed base plus a small share of the
  // screen width, kept between a minimum and maximum
  width = Math.min(Math.max(130 + window.innerWidth * 0.08, 140), 360);
  height = width * Math.sqrt(3) / 2;

  canvas.width = window.innerWidth * ratio;
  canvas.height = window.innerHeight * ratio;

  tile.width = shapeLayer.width = Math.ceil((width + bleed * 2) * ratio);
  tile.height = shapeLayer.height = Math.ceil((height + bleed * 2) * ratio);

  // Top-left of the original triangle, placed so its bottom-right corner is
  // in the middle of the screen, where six mirrored triangles meet
  origin = [window.innerWidth / 2 - width, window.innerHeight / 2 - height];

  buildMirrors();
}

/* Mirrors
   ========================================================================== */
// Each triangle's position is an affine matrix [a, b, c, d, e, f], the same
// order as canvas transform(): x' = a*x + c*y + e, y' = b*x + d*y + f

// Apply matrix m to point p
function applyMatrix(m, p) {
  return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
}

// Matrix that applies m first, then n
function combine(n, m) {
  return [
    n[0] * m[0] + n[2] * m[1],
    n[1] * m[0] + n[3] * m[1],
    n[0] * m[2] + n[2] * m[3],
    n[1] * m[2] + n[3] * m[3],
    n[0] * m[4] + n[2] * m[5] + n[4],
    n[1] * m[4] + n[3] * m[5] + n[5],
  ];
}

// Matrix that reflects across the line through points p and q
function reflectAcross(p, q) {
  let dx = q[0] - p[0];
  let dy = q[1] - p[1];
  let length = Math.hypot(dx, dy);
  let ux = dx / length;
  let uy = dy / length;
  let a = 2 * ux * ux - 1;
  let b = 2 * ux * uy;
  let d = 2 * uy * uy - 1;
  return [a, b, b, d, p[0] - (a * p[0] + b * p[1]), p[1] - (b * p[0] + d * p[1])];
}

// Reflect the triangle across its edges, then the copies across theirs, and so
// on, keeping every copy that lands on screen
function buildMirrors() {
  let corners = [[width / 2, 0], [width, height], [0, height]];
  let bounds = {
    left: -width,
    top: -height,
    right: window.innerWidth + width,
    bottom: window.innerHeight + height,
  };

  let queue = [[1, 0, 0, 1, origin[0], origin[1]]];
  let seen = {};
  mirrors = [];

  while (queue.length) {
    let matrix = queue.shift();
    let points = corners.map(function(corner) {
      return applyMatrix(matrix, corner);
    });

    // Triangles are matched by their centre, so each spot is only filled once
    let cx = (points[0][0] + points[1][0] + points[2][0]) / 3;
    let cy = (points[0][1] + points[1][1] + points[2][1]) / 3;
    let key = Math.round(cx) + ',' + Math.round(cy);
    if (seen[key]) continue;
    seen[key] = true;

    if (cx < bounds.left || cx > bounds.right || cy < bounds.top || cy > bounds.bottom) continue;

    mirrors.push(matrix);

    for (let i = 0; i < 3; i++) {
      queue.push(combine(reflectAcross(points[i], points[(i + 1) % 3]), matrix));
    }
  }
}

/* Drawing
   ========================================================================== */

// Draw one shape centred on 0,0, with s as its width
function drawShape(c, type, s) {
  c.beginPath();
  if (type === 'circle') {
    c.arc(0, 0, s / 2, 0, Math.PI * 2);
  } else if (type === 'square') {
    c.rect(-s / 2, -s / 2, s, s);
  } else if (type === 'triangle') {
    c.moveTo(0, -s / 2);
    c.lineTo(s / 2, s / 2);
    c.lineTo(-s / 2, s / 2);
  } else if (type === 'semicircle') {
    // Half a circle in a box half as tall as it is wide, flat side down
    c.arc(0, s / 4, s / 2, Math.PI, Math.PI * 2);
  } else if (type === 'bar') {
    c.rect(-s / 2, -s / 8, s, s / 4);
  }
  c.closePath();
  c.fill();
}

// Draw the shapes into the single triangle image
function drawTile(current) {
  // Shapes first, on a clear layer, multiplied with each other only
  shapeCtx.setTransform(ratio, 0, 0, ratio, bleed * ratio, bleed * ratio);
  shapeCtx.clearRect(-bleed, -bleed, width + bleed * 2, height + bleed * 2);
  shapeCtx.globalCompositeOperation = blendMode;

  current.forEach(function(shape, i) {
    shapeCtx.save();
    shapeCtx.translate(shape.left * width, shape.top * height);
    shapeCtx.rotate(shape.rotation * Math.PI / 180);
    shapeCtx.fillStyle = shapes[i].colour;
    drawShape(shapeCtx, shapes[i].type, shape.size * width);
    shapeCtx.restore();
  });

  // Then the triangle, slightly oversized so neighbouring tiles overlap
  let grow = (height / 3 + bleed) / (height / 3);
  let cx = width / 2;
  let cy = height * 2 / 3;
  let corners = [[width / 2, 0], [width, height], [0, height]].map(function(p) {
    return [cx + (p[0] - cx) * grow, cy + (p[1] - cy) * grow];
  });

  tileCtx.setTransform(1, 0, 0, 1, 0, 0);
  tileCtx.clearRect(0, 0, tile.width, tile.height);
  tileCtx.setTransform(ratio, 0, 0, ratio, bleed * ratio, bleed * ratio);
  tileCtx.save();
  tileCtx.beginPath();
  tileCtx.moveTo(corners[0][0], corners[0][1]);
  tileCtx.lineTo(corners[1][0], corners[1][1]);
  tileCtx.lineTo(corners[2][0], corners[2][1]);
  tileCtx.closePath();
  tileCtx.clip();
  tileCtx.fillStyle = triangleColour;
  tileCtx.fillRect(-bleed, -bleed, width + bleed * 2, height + bleed * 2);
  tileCtx.setTransform(1, 0, 0, 1, 0, 0);
  tileCtx.drawImage(shapeLayer, 0, 0);
  tileCtx.restore();
}

// Stamp the triangle image onto the screen once for every mirror
function draw(current) {
  drawTile(current);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  mirrors.forEach(function(m) {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.drawImage(tile, -bleed, -bleed, width + bleed * 2, height + bleed * 2);
  });
}

/* Layout
   ========================================================================== */
// Positions are fractions of the triangle's width and height, so they survive a resize

function generate() {
  return shapes.map(function() {
    // Pick a height first, then keep the centre inside the triangle at that height
    let top = random(0.25, 0.9);
    let halfWidth = top / 2;

    return {
      top: top,
      left: random(0.5 - halfWidth, 0.5 + halfWidth),
      size: random(0.25, 0.55),
      rotation: random(0, 360),
    };
  });
}

// Move smoothly from one layout to the next
let animation;
function animateTo(next) {
  // From blank, grow each shape in place from nothing
  let from = layout.length ? layout : next.map(function(shape) {
    return $.extend({}, shape, { size: 0 });
  });
  let start = performance.now();
  layout = next;
  cancelAnimationFrame(animation);

  function frame(now) {
    let t = Math.min((now - start) / duration, 1);
    let eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

    draw(from.map(function(shape, i) {
      let to = next[i];
      return {
        top: shape.top + (to.top - shape.top) * eased,
        left: shape.left + (to.left - shape.left) * eased,
        size: shape.size + (to.size - shape.size) * eased,
        rotation: shape.rotation + (to.rotation - shape.rotation) * eased,
      };
    }));

    if (t < 1) animation = requestAnimationFrame(frame);
  }

  animation = requestAnimationFrame(frame);
}

/* Start
   ========================================================================== */

resize();
draw(layout);

// Rebuild the mirrors when the window changes size
let resizeTimer;
$(window).on('resize', function() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function() {
    resize();
    draw(layout);
  }, 150);
});

$('.o-input-group--blend input:radio').click(function() {
  blendMode = this.value;
  draw(layout);
});

$('#toggle').click(function(e) {
  document.getElementById('toggle').innerText = 'again';
  animateTo(generate());
});
