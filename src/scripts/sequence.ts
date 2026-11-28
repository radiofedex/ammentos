// Sequenza di fotogrammi su canvas, pilotata da un valore 0..1.
// Carica prima un campione sparso di fotogrammi (scrub grossolano subito),
// poi riempie i buchi; disegna sempre il fotogramma disponibile piu vicino.
export class FrameSequence {
	private frames: (HTMLImageElement | undefined)[];
	private ctx: CanvasRenderingContext2D;
	private w = 0;
	private h = 0;
	private last = -1;

	constructor(
		private canvas: HTMLCanvasElement,
		private base: string,
		private count: number,
	) {
		this.frames = new Array(count);
		this.ctx = canvas.getContext('2d', { alpha: false })!;
		this.resize();
		this.load();
	}

	private src(i: number) {
		return `${this.base}/${String(i + 1).padStart(3, '0')}.webp`;
	}

	private async load() {
		const step = 6;
		const order: number[] = [0, this.count - 1];
		for (let i = step; i < this.count - 1; i += step) order.push(i);
		for (let i = 0; i < this.count; i++) if (!order.includes(i)) order.push(i);
		const queue = [...order];
		const worker = async () => {
			while (queue.length) {
				const i = queue.shift()!;
				const img = new Image();
				img.src = this.src(i);
				try {
					await img.decode();
					this.frames[i] = img;
					if (this.last >= 0) this.draw(this.last, true);
				} catch {}
			}
		};
		await Promise.all([worker(), worker(), worker()]);
	}

	resize() {
		const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
		this.w = Math.round(window.innerWidth * dpr);
		this.h = Math.round(window.innerHeight * dpr);
		this.canvas.width = this.w;
		this.canvas.height = this.h;
		if (this.last >= 0) this.draw(this.last, true);
	}

	/** p in 0..1 */
	draw(p: number, force = false) {
		const f = Math.min(this.count - 1, Math.max(0, p * (this.count - 1)));
		const idx = Math.round(f);
		if (!force && idx === this.last) return;
		this.last = idx;
		let img = this.frames[idx];
		if (!img) {
			for (let d = 1; d < this.count && !img; d++) img = this.frames[idx - d] ?? this.frames[idx + d];
		}
		if (!img) return;
		const s = Math.max(this.w / img.naturalWidth, this.h / img.naturalHeight);
		const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
		this.ctx.drawImage(img, (this.w - dw) / 2, (this.h - dh) / 2, dw, dh);
	}
}
