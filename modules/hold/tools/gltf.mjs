// A prop's geometry from a .gltf, without its textures (Node has no images). Handed to three's loader as a .glb built in memory.
import fs from 'fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export async function gltf(file) {
	const j = JSON.parse(fs.readFileSync(file, 'utf8'));
	if (j.buffers.length !== 1) throw new Error(`${file}: expected one buffer, found ${j.buffers.length}`);
	for (const k of ['textures', 'images', 'samplers', 'extensionsUsed', 'extensionsRequired']) delete j[k];
	j.materials = (j.materials || []).map(m => ({ name: m.name }));
	const bin = fs.readFileSync(new URL(j.buffers[0].uri, file));
	delete j.buffers[0].uri;
	const pad = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]),
		chunk = (b, type) => {
			const h = Buffer.alloc(8);
			h.writeUInt32LE(b.length);
			h.writeUInt32LE(type, 4);
			return Buffer.concat([h, b]);
		},
		body = Buffer.concat([chunk(pad(Buffer.from(JSON.stringify(j)), 32), 0x4e4f534a), chunk(pad(bin, 0), 0x004e4942)]),
		head = Buffer.alloc(12);
	head.writeUInt32LE(0x46546c67);
	head.writeUInt32LE(2, 4);
	head.writeUInt32LE(12 + body.length, 8);
	const all = Buffer.concat([head, body]);
	return (await new Promise((ok, no) => new GLTFLoader().parse(all.buffer.slice(all.byteOffset, all.byteOffset + all.length), '', ok, no)))
		.scene;
}
