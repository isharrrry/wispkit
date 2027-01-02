// Small ELF64 with dc_meta_entries, matching Drawcode's documented 200-byte metadata record layout.
export function elf(type = 1) {
	const bytes = Buffer.alloc(888);
	bytes.set([127, 69, 76, 70, 2, 1, 1]);
	bytes.writeUInt16LE(type, 16);
	bytes.writeUInt16LE(62, 18);
	bytes.writeUInt32LE(1, 20);
	bytes.writeBigUInt64LE(696n, 40);
	bytes.writeUInt16LE(64, 58);
	bytes.writeUInt16LE(3, 60);
	bytes.writeUInt16LE(2, 62);
	bytes.write('1', 64 + 48);
	bytes.write('anchor', 64 + 96);
	bytes.write('dc_meta_entry', 64 + 144);
	bytes.write('module', 264 + 96);
	bytes.write('voltage', 464);
	bytes.write('signal', 464 + 96);
	bytes.write('double', 464 + 144);
	for (const offset of [64, 264, 464]) bytes.write('board', offset + 112);
	bytes.write('\0.shstrtab\0dc_meta_entries\0', 664);
	for (const [start, name, at, size] of [[760, 11, 64, 600], [824, 1, 664, 27]]) {
		bytes.writeUInt32LE(name, start);
		bytes.writeUInt32LE(1, start + 4);
		bytes.writeBigUInt64LE(BigInt(at), start + 24);
		bytes.writeBigUInt64LE(BigInt(size), start + 32);
	}
	return bytes;
}
