const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;
const rad = (deg) => deg * DEG;
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
function loadImage(name) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = "/assets/geo/" + name + ".jpg";
  });
}
// All textures share the same 2:1 longitude/latitude projection.
function geometryPath(geometry, w, h) {
  const path = new Path2D();
  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  for (const rings of polygons)
    for (const ring of rings) {
      ring.forEach(([lon, lat], i) => {
        const x = ((lon + 180) * w) / 360,
          y = ((90 - lat) * h) / 180;
        if (i === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      });
      path.closePath();
    }
  return path;
}
async function hardware(canvas) {
  const T = await import("/vendor/three/three.module.js");
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
  camera.position.z = 4;
  const texture = new T.Texture();
  texture.minFilter = T.LinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.wrapS = T.RepeatWrapping;
  const material = new T.ShaderMaterial({
    uniforms: { atlas: { value: texture } },
    vertexShader: `varying vec2 coords; varying vec3 n;
      void main(){coords=uv; n=normalMatrix*normal;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `uniform sampler2D atlas; varying vec2 coords; varying vec3 n;
      void main(){float front=max(normalize(n).z,0.0);
      vec3 tex=texture2D(atlas,coords).rgb;
      vec3 rim=vec3(.16,.51,.61)*pow(1.0-front,4.0);
      gl_FragColor=vec4(tex*(.70+.30*front)+rim,1.0);}`,
  });
  const sphere = new T.Mesh(new T.SphereGeometry(1, 96, 64), material);
  scene.add(sphere);
  return {
    texture(map) {
      texture.image = map;
      texture.needsUpdate = true;
    },
    resize(w, h) {
      renderer.setSize(w, h, false);
      camera.left = -w / h;
      camera.right = w / h;
      camera.updateProjectionMatrix();
    },
    draw(lon, lat, radius) {
      sphere.rotation.set(lat, -Math.PI / 2 - lon, 0, "XYZ");
      sphere.scale.setScalar(radius);
      renderer.render(scene, camera);
    },
  };
}
// Orthographic sphere projection for systems with WebGL disabled.
function software(canvas) {
  const ctx = canvas.getContext("2d");
  let data, tw, th;
  return {
    texture(map) {
      tw = map.width;
      th = map.height;
      data = map.getContext("2d").getImageData(0, 0, tw, th).data;
    },
    resize(w, h) {
      const scale = Math.min(1, 480 / h, 920 / w);
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
    },
    draw(lon, lat, radius) {
      if (!data) return;
      const w = canvas.width,
        h = canvas.height,
        r = (h * radius) / 2;
      const frame = ctx.createImageData(w, h),
        pixels = frame.data;
      const sl = Math.sin(lat),
        cl = Math.cos(lat);
      for (
        let py = Math.max(0, Math.floor(h / 2 - r));
        py < Math.min(h, h / 2 + r);
        py++
      ) {
        const y = (h / 2 - py) / r,
          span = Math.sqrt(Math.max(0, 1 - y * y));
        for (
          let px = Math.max(0, Math.ceil(w / 2 - span * r));
          px < Math.min(w, w / 2 + span * r);
          px++
        ) {
          const x = (px - w / 2) / r,
            z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
          const longitude = lon + Math.atan2(x, cl * z - sl * y);
          const latitude = Math.asin(clamp(sl * z + cl * y, -1, 1));
          const u = ((Math.floor((longitude / TAU + 0.5) * tw) % tw) + tw) % tw;
          const v = clamp(
            Math.floor((0.5 - latitude / Math.PI) * th),
            0,
            th - 1,
          );
          const dest = 4 * (py * w + px),
            src = 4 * (v * tw + u);
          const rim = (1 - z) ** 4,
            shade = 0.7 + 0.3 * z;
          pixels[dest] = data[src] * shade + 41 * rim;
          pixels[dest + 1] = data[src + 1] * shade + 130 * rim;
          pixels[dest + 2] = data[src + 2] * shade + 156 * rim;
          pixels[dest + 3] = 255;
        }
      }
      ctx.putImageData(frame, 0, 0);
    },
  };
}
export async function createGlobe(map) {
  const [day, night, geo] = await Promise.all([
    loadImage("day"),
    loadImage("night"),
    fetch("/assets/geo/countries.geojson").then((r) => r.json()),
  ]);
  let view,
    slow = false;
  try {
    view = await hardware(map.querySelector("#earth"));
  } catch {
    slow = true;
    map.querySelector("#earth").hidden = true;
    const f = map.querySelector("#flat");
    f.hidden = false;
    view = software(f);
  }
  const texture = document.createElement("canvas");
  texture.width = 2048;
  texture.height = 1024;
  const ctx = texture.getContext("2d", { willReadFrequently: slow });
  const paths = geo.features.map((f) => ({
    code: f.properties.code,
    path: geometryPath(f.geometry, 2048, 1024),
  }));
  let country,
    theme = "dark",
    lon = rad(17.5),
    lat = rad(-12.3),
    zoom = 1,
    goal = null;
  let spin = !reduced,
    dirty = true,
    last = 0,
    hold = performance.now() + 4500,
    drag = null,
    visible = true,
    aspect = 1;
  const spinButton = document.querySelector("#spin");
  function paint() {
    const dark = theme === "dark";
    ctx.drawImage(dark ? night : day, 0, 0, 2048, 1024);
    if (dark) {
      ctx.globalAlpha = 0.15;
      ctx.drawImage(day, 0, 0, 2048, 1024);
      ctx.globalAlpha = 1;
    }
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = dark ? "rgba(149,195,212,.55)" : "rgba(245,255,250,.62)";
    for (const { path } of paths) ctx.stroke(path);
    if (country) {
      const shape = paths.find((p) => p.code === country.code);
      if (shape) {
        ctx.fillStyle = "rgba(62,211,184,.42)";
        ctx.fill(shape.path, "evenodd");
        ctx.strokeStyle = "#85f4d7";
        ctx.lineWidth = 2.6;
        ctx.stroke(shape.path);
      }
      const x = ((country.lon + 180) * 2048) / 360,
        y = ((90 - country.lat) * 1024) / 180;
      ctx.fillStyle = "#c5fff2";
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "#79f6cc";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, TAU);
      ctx.stroke();
    }
    view.texture(texture);
    dirty = true;
  }
  function syncSpin() {
    const label = spin ? "Rotation pausieren" : "Rotation starten";
    spinButton.setAttribute("aria-label", label);
    spinButton.title = label;
    const symbol = spin
      ? '<path d="M8 5v14m8-14v14"/>'
      : '<path d="m8 5 10 7-10 7z"/>';
    spinButton.innerHTML =
      '<svg class="ico" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" aria-hidden="true">' +
      symbol +
      "</svg>";
  }
  function setZoom(delta) {
    zoom = clamp(zoom + delta, 0.65, 1.55);
    dirty = true;
  }
  spinButton.onclick = () => {
    spin = !spin;
    goal = null;
    hold = 0;
    syncSpin();
  };
  document.querySelector("#zoomin").onclick = () => setZoom(0.12);
  document.querySelector("#zoomout").onclick = () => setZoom(-0.12);
  map.onpointerdown = (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY };
    map.setPointerCapture(e.pointerId);
    goal = null;
  };
  map.onpointermove = (e) => {
    if (!drag) return;
    lon -= (e.clientX - drag.x) * 0.006;
    lat = clamp(lat + (e.clientY - drag.y) * 0.006, -1.49, 1.49);
    drag = { x: e.clientX, y: e.clientY };
    dirty = true;
  };
  map.onpointerup = map.onpointercancel = () => {
    drag = null;
    hold = performance.now() + 3500;
  };
  map.onkeydown = (e) => {
    const keys = [
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ArrowDown",
      "+",
      "=",
      "-",
    ];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    goal = null;
    hold = performance.now() + 3500;
    if (e.key === "ArrowLeft") lon -= 0.12;
    if (e.key === "ArrowRight") lon += 0.12;
    if (e.key === "ArrowUp") lat += 0.12;
    if (e.key === "ArrowDown") lat -= 0.12;
    lat = clamp(lat, -1.49, 1.49);
    if (e.key === "+" || e.key === "=") setZoom(0.12);
    if (e.key === "-") setZoom(-0.12);
    dirty = true;
  };
  new ResizeObserver(() => {
    const { width: w, height: h } = map.getBoundingClientRect();
    if (w && h) {
      aspect = w / h;
      view.resize(w, h);
      dirty = true;
    }
  }).observe(map);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    dirty = true;
  }).observe(map);
  function frame(now) {
    requestAnimationFrame(frame);
    if (!visible || document.hidden || now - last < (slow ? 83 : 30)) return;
    const dt = Math.min((now - last) / 1000, 0.12);
    last = now;
    if (goal) {
      const dx = Math.atan2(Math.sin(goal.lon - lon), Math.cos(goal.lon - lon)),
        dy = goal.lat - lat;
      const f = reduced ? 1 : 1 - Math.exp(-dt * 5.5);
      lon += dx * f;
      lat += dy * f;
      dirty = true;
      if (Math.abs(dx) + Math.abs(dy) < 0.002 || reduced) goal = null;
    } else if (spin && !drag && now > hold) {
      lon += dt * 0.038;
      dirty = true;
    }
    if (dirty) {
      view.draw(lon, lat, 0.86 * zoom * Math.min(1, aspect));
      dirty = false;
    }
  }
  paint();
  syncSpin();
  requestAnimationFrame(frame);
  return {
    select(c) {
      country = c;
      goal = { lon: rad(c.lon), lat: rad(c.lat) };
      hold = performance.now() + 5500;
      paint();
    },
    theme(value) {
      theme = value;
      paint();
    },
  };
}
