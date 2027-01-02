import { parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { parseAny } from '../../submodules/drawcode/typescript/src/parse.ts';
import { toDrawio } from '../../submodules/drawcode/typescript/src/drawio.ts';
import { readArtifact } from '../../submodules/drawcode/typescript/src/artifact/read.ts';
import { canonicalArtifactJson } from '../../submodules/drawcode/typescript/src/artifact/inspect.ts';

if (workerData.sources) {
	const model = parseAny(workerData.sources, workerData.base);
	parentPort.postMessage(toDrawio(model, false, true, false));
} else {
	const model = await readArtifact(workerData.file, {
		metadataToolPath: fileURLToPath(new URL('./metadata/drawcode-metadata.dll', import.meta.url)),
	});
	parentPort.postMessage({ model, json: canonicalArtifactJson(model) });
}
