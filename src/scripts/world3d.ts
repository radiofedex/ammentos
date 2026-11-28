import * as THREE from 'three';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

// ---------- Palette ----------
const C = {
	horizon: new THREE.Color('#d29a68'),
	mid: new THREE.Color('#3a5d77'),
	zenith: new THREE.Color('#0f2638'),
	fog: new THREE.Color('#2a4558'),
	deep: new THREE.Color('#06182a'),
	shallow: new THREE.Color('#1d4a5c'),
	foam: new THREE.Color('#f4efe6'),
	sun: new THREE.Color('#ffc48a'),
};
const SUN_DIR = new THREE.Vector3(0.45, 0.2, -1).normalize();
const FOG_DENSITY = 0.0028;

// ---------- Rumore ----------
function hash(x: number, y: number) {
	const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
	return s - Math.floor(s);
}
function vnoise(x: number, y: number) {
	const xi = Math.floor(x), yi = Math.floor(y);
	const xf = x - xi, yf = y - yi;
	const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
	const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
	return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number, oct = 5) {
	let amp = 0.5, f = 1, sum = 0;
	for (let i = 0; i < oct; i++) {
		sum += amp * vnoise(x * f, y * f);
		f *= 2.03;
		amp *= 0.5;
	}
	return sum;
}
const smooth = (a: number, b: number, x: number) => {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
};

function terrainHeight(x: number, z: number) {
	const depth = smooth(-30, -260, z);
	const ridge = 1 - Math.abs(2 * fbm(x * 0.0065 + 3.1, z * 0.0065 - 1.7, 4) - 1);
	let h = Math.pow(ridge, 1.7) * 80 * depth;
	h += fbm(x * 0.03, z * 0.03, 4) * 12 * depth;
	const peak = Math.exp(-(((x - 25) ** 2) / (2 * 58 ** 2) + ((z + 215) ** 2) / (2 * 68 ** 2)));
	const crag = 1 - Math.abs(2 * fbm(x * 0.022 + 9.3, z * 0.022 + 4.1, 5) - 1);
	h += peak * (80 + 45 * Math.pow(crag, 1.4));
	h += fbm(x * 0.11, z * 0.11, 3) * 5 * smooth(8, 40, h);
	h -= 4;
	return Math.max(h, -8);
}

// ---------- Scena ----------
export function initWorld(canvas: HTMLCanvasElement, reduced: boolean) {
	const small = window.innerWidth < 768;
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 1.75));
	renderer.toneMapping = THREE.NoToneMapping;

	const scene = new THREE.Scene();
	scene.fog = new THREE.FogExp2(C.fog, FOG_DENSITY);
	const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 2200);

	// Cielo
	const sky = new THREE.Mesh(
		new THREE.SphereGeometry(1500, 32, 16),
		new THREE.ShaderMaterial({
			side: THREE.BackSide,
			depthWrite: false,
			fog: false,
			uniforms: {
				uHorizon: { value: C.horizon },
				uMid: { value: C.mid },
				uZenith: { value: C.zenith },
				uSun: { value: SUN_DIR },
				uSunColor: { value: C.sun },
			},
			vertexShader: /* glsl */ `
				varying vec3 vDir;
				void main() {
					vDir = normalize(position);
					gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
				}`,
			fragmentShader: /* glsl */ `
				uniform vec3 uHorizon, uMid, uZenith, uSun, uSunColor;
				varying vec3 vDir;
				void main() {
					float h = clamp(vDir.y, 0.0, 1.0);
					vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.18, h));
					col = mix(col, uZenith, smoothstep(0.12, 0.8, h));
					float s = max(dot(normalize(vDir), uSun), 0.0);
					col += uSunColor * (pow(s, 6.0) * 0.28 + pow(s, 90.0) * 0.5 + smoothstep(0.9993, 0.9997, s) * 0.45);
					gl_FragColor = vec4(col, 1.0);
					#include <colorspace_fragment>
				}`,
		}),
	);
	scene.add(sky);

	// Luci
	scene.add(new THREE.HemisphereLight('#7f9fb8', '#26303a', 0.9));
	const sunLight = new THREE.DirectionalLight('#ffc795', 2.3);
	sunLight.position.set(0.7, 0.5, 0.45).multiplyScalar(300);
	scene.add(sunLight);

	// Montagne
	{
		const W = 760, D = 440, sx = small ? 190 : 300, sz = small ? 110 : 176;
		const geo = new THREE.PlaneGeometry(W, D, sx, sz);
		geo.rotateX(-Math.PI / 2);
		const pos = geo.attributes.position as THREE.BufferAttribute;
		const colors = new Float32Array(pos.count * 3);
		for (let i = 0; i < pos.count; i++) {
			const x = pos.getX(i);
			const z = pos.getZ(i) - 250;
			pos.setZ(i, z);
			pos.setY(i, terrainHeight(x, z));
		}
		geo.computeVertexNormals();
		const nrm = geo.attributes.normal as THREE.BufferAttribute;
		const rock = new THREE.Color('#46535f'), rockWarm = new THREE.Color('#7a6f64');
		const grass = new THREE.Color('#3f5f55'), sand = new THREE.Color('#cdbb97'), snow = new THREE.Color('#fdfaf3');
		const tmp = new THREE.Color();
		for (let i = 0; i < pos.count; i++) {
			const h = pos.getY(i);
			const slope = 1 - nrm.getY(i);
			const n = fbm(pos.getX(i) * 0.08, pos.getZ(i) * 0.08, 3);
			tmp.copy(rock).lerp(rockWarm, n * 0.8 + smooth(0.1, 0.5, slope) * 0.3);
			tmp.multiplyScalar(0.82 + 0.36 * hash(Math.floor(pos.getX(i) * 0.5), Math.floor(pos.getZ(i) * 0.5)));
			tmp.lerp(grass, (1 - smooth(14, 40, h + n * 12)) * (1 - smooth(0.25, 0.45, slope)));
			tmp.lerp(sand, 1 - smooth(-1, 2.2, h));
			const snowAmt = smooth(58, 70, h + n * 14 - slope * 55);
			tmp.lerp(snow, snowAmt);
			colors[i * 3] = tmp.r;
			colors[i * 3 + 1] = tmp.g;
			colors[i * 3 + 2] = tmp.b;
		}
		geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
		scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })));

		// Pini
		const count = small ? 1600 : 4200;
		const trees = new THREE.InstancedMesh(
			new THREE.ConeGeometry(1, 5, 6).translate(0, 2.5, 0),
			new THREE.MeshLambertMaterial({ color: '#ffffff' }),
			count,
		);
		const treeCol = new THREE.Color();
		const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
		let placed = 0, tries = 0;
		while (placed < count && tries < count * 40) {
			tries++;
			const x = (Math.random() - 0.5) * 520, z = -40 - Math.random() * 260;
			const h = terrainHeight(x, z);
			if (h < 1.5 || h > 26) continue;
			const dx = terrainHeight(x + 2, z) - h, dz = terrainHeight(x, z + 2) - h;
			if (Math.hypot(dx, dz) > 1.1) continue;
			const k = 0.45 + Math.random() * 0.6;
			p.set(x, h - 0.2, z);
			s.set(k, k * (1 + Math.random() * 0.6), k);
			m.compose(p, q, s);
			trees.setColorAt(placed, treeCol.set('#1f3a35').lerp(new THREE.Color('#3f6350'), Math.random() * 0.7));
			trees.setMatrixAt(placed++, m);
		}
		trees.count = placed;
		scene.add(trees);
	}

	// Mare
	const oceanUniforms = {
		uTime: { value: 0 },
		uAmp: { value: 0.3 },
		uDeep: { value: C.deep },
		uShallow: { value: C.shallow },
		uFoam: { value: C.foam },
		uHorizon: { value: C.horizon },
		uMid: { value: C.mid },
		uZenith: { value: C.zenith },
		uFog: { value: C.fog },
		uFogDensity: { value: FOG_DENSITY },
		uSun: { value: SUN_DIR },
		uSunColor: { value: C.sun },
	};
	const oceanGeo = new THREE.PlaneGeometry(1400, 1400, small ? 260 : 420, small ? 260 : 420);
	oceanGeo.rotateX(-Math.PI / 2);
	const ocean = new THREE.Mesh(
		oceanGeo,
		new THREE.ShaderMaterial({
			uniforms: oceanUniforms,
			vertexShader: /* glsl */ `
				uniform float uTime, uAmp;
				varying vec3 vWorld, vNormal;
				varying float vCrest;
				const int N = 4;
				void main() {
					vec3 p = position;
					vec2 dirs[4] = vec2[4](vec2(-0.78,0.62), vec2(-0.55,0.83), vec2(-0.95,0.3), vec2(-0.3,0.95));
					float len[4] = float[4](90.0, 41.0, 20.0, 9.0);
					float st[4] = float[4](0.22, 0.16, 0.11, 0.07);
					vec3 n = vec3(0.0, 1.0, 0.0);
					float crest = 0.0;
					for (int i = 0; i < N; i++) {
						vec2 d = normalize(dirs[i]);
						float k = 6.28318 / len[i];
						float c = sqrt(9.8 / k);
						float steep = st[i] * uAmp;
						float f = k * (dot(d, position.xz) - c * uTime);
						float a = steep / k;
						p.x += d.x * a * cos(f);
						p.z += d.y * a * cos(f);
						p.y += a * sin(f);
						n.x -= d.x * steep * cos(f);
						n.z -= d.y * steep * cos(f);
						n.y -= steep * sin(f);
						crest += steep * sin(f);
					}
					vNormal = normalize(n);
					vCrest = crest;
					vec4 w = modelMatrix * vec4(p, 1.0);
					vWorld = w.xyz;
					gl_Position = projectionMatrix * viewMatrix * w;
				}`,
			fragmentShader: /* glsl */ `
				uniform vec3 uDeep, uShallow, uFoam, uHorizon, uMid, uZenith, uFog, uSun, uSunColor;
				uniform float uFogDensity, uAmp, uTime;
				varying vec3 vWorld, vNormal;
				varying float vCrest;
				float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
				float vn(vec2 p) {
					vec2 i = floor(p), f = fract(p);
					f = f * f * (3.0 - 2.0 * f);
					return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y);
				}
				void main() {
					vec3 V = normalize(cameraPosition - vWorld);
					vec3 N = normalize(vNormal);
					float fres = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 4.5);
					vec3 R = reflect(-V, N);
					float ry = clamp(R.y, 0.0, 1.0);
					vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.2, ry));
					sky = mix(sky, uZenith, smoothstep(0.15, 0.85, ry));
					float sdot = max(dot(R, uSun), 0.0);
					sky += uSunColor * (pow(sdot, 40.0) * 0.6 + pow(sdot, 400.0) * 2.2);

					float body = smoothstep(-1.2, 1.4, vCrest * 6.0 + vWorld.y);
					vec3 water = mix(uDeep, uShallow, body * 0.8);
					// luce che attraversa la cresta
					water += uShallow * 0.35 * smoothstep(0.35, 0.9, vCrest) * max(dot(N, uSun), 0.0);
					vec3 col = mix(water, sky, fres);

					float foamNoise = vn(vWorld.xz * 0.9 + uTime * 0.15) * 0.6 + vn(vWorld.xz * 2.7 - uTime * 0.2) * 0.4;
					float foam = smoothstep(0.3, 0.62, vCrest + (foamNoise - 0.5) * 0.45 * (0.4 + uAmp));
					foam *= smoothstep(0.5, 1.2, uAmp);
					col = mix(col, uFoam, foam * 0.92);

					float dist = length(cameraPosition - vWorld);
					float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
					col = mix(col, uFog, clamp(fogF, 0.0, 1.0));
					gl_FragColor = vec4(col, 1.0);
					#include <colorspace_fragment>
				}`,
		}),
	);
	ocean.frustumCulled = false;
	scene.add(ocean);

	// Spruzzi
	const SPRAY = small ? 260 : 700;
	const sprayGeo = new THREE.BufferGeometry();
	const sprayPos = new Float32Array(SPRAY * 3);
	const seeds = Array.from({ length: SPRAY }, () => [Math.random(), Math.random(), Math.random(), Math.random()]);
	sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
	const sprite = (() => {
		const c = document.createElement('canvas');
		c.width = c.height = 64;
		const g = c.getContext('2d')!;
		const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
		grad.addColorStop(0, 'rgba(255,255,255,1)');
		grad.addColorStop(0.45, 'rgba(255,255,255,0.45)');
		grad.addColorStop(1, 'rgba(255,255,255,0)');
		g.fillStyle = grad;
		g.fillRect(0, 0, 64, 64);
		return new THREE.CanvasTexture(c);
	})();
	const sprayMat = new THREE.PointsMaterial({ color: '#f4efe6', map: sprite, size: 1.3, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true });
	const spray = new THREE.Points(sprayGeo, sprayMat);
	spray.frustumCulled = false;
	scene.add(spray);

	// ---------- Camera ----------
	const posCurve = new THREE.CatmullRomCurve3([
		new THREE.Vector3(-70, 52, 160),
		new THREE.Vector3(-24, 26, 84),
		new THREE.Vector3(0, 7.5, 52),
		new THREE.Vector3(0, 3.4, 38),
		new THREE.Vector3(0, 1.9, 30),
	]);
	const lookCurve = new THREE.CatmullRomCurve3([
		new THREE.Vector3(18, 58, -210),
		new THREE.Vector3(18, 40, -190),
		new THREE.Vector3(6, 14, -60),
		new THREE.Vector3(48, 9, -20),
		new THREE.Vector3(100, 5, -50),
	]);
	const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
	const fwd = new THREE.Vector3(), right = new THREE.Vector3();

	let target = 0, t = 0, time = 0;

	function resize() {
		const w = window.innerWidth, h = window.innerHeight;
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		camera.fov = camera.aspect < 1 ? 58 : 38;
		camera.updateProjectionMatrix();
	}

	function frame(dt: number) {
		t += (target - t) * Math.min(1, dt * 4);
		time += dt;
		posCurve.getPoint(t, camPos);
		lookCurve.getPoint(t, camLook);
		const swell = smooth(0.2, 0.5, t);
		camPos.y += Math.sin(time * 0.7) * 0.25 * swell;
		camPos.x += Math.sin(time * 0.35) * 0.6 * swell;
		camera.position.copy(camPos);
		camera.lookAt(camLook);
		sky.position.copy(camera.position);

		oceanUniforms.uTime.value = time * 0.6;
		oceanUniforms.uAmp.value = 0.3 + 1.25 * smooth(0.2, 0.92, t);

		const burst = smooth(0.8, 1.0, t);
		sprayMat.opacity = burst * 0.85;
		if (burst > 0) {
			const arr = sprayGeo.attributes.position as THREE.BufferAttribute;
			fwd.copy(camLook).sub(camPos).setY(0).normalize();
			right.set(-fwd.z, 0, fwd.x);
			for (let i = 0; i < SPRAY; i++) {
				const [a, b, c, d] = seeds[i];
				const u = (time * (0.25 + d * 0.3) + a) % 1;
				const ahead = 14 + c * 16, side = (b - 0.5) * 44 * (0.4 + u);
				arr.setXYZ(
					i,
					camPos.x + fwd.x * ahead + right.x * side,
					0.8 + Math.sin(u * Math.PI) * (2 + c * 8) * burst,
					camPos.z + fwd.z * ahead + right.z * side,
				);
			}
			arr.needsUpdate = true;
		}
		renderer.render(scene, camera);
	}

	resize();
	window.addEventListener('resize', () => {
		resize();
		if (reduced) frame(0);
	});

	if (reduced) {
		frame(0);
		return { setProgress() {} };
	}

	gsap.ticker.add((_, deltaMs) => frame(Math.min(deltaMs / 1000, 0.05)));
	return {
		setProgress(p: number) {
			target = Math.min(1, Math.max(0, p));
		},
	};
}
