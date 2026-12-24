import { parseXmlVtuMetrics } from './backend/openfoamRunner.js';

function float32ArrayToBase64(values) {
  const buf = Buffer.alloc(values.length * 4);
  for (let i = 0; i < values.length; i++) {
    buf.writeFloatLE(values[i], i * 4);
  }
  return buf.toString('base64');
}

function buildVtuXml(pointCount, uValues, pValues) {
  const uB64 = float32ArrayToBase64(uValues);
  const pB64 = float32ArrayToBase64(pValues);
  return `<?xml version='1.0'?>
<VTKFile type='UnstructuredGrid' version='0.1' byte_order='LittleEndian' header_type='UInt64'>
  <UnstructuredGrid>
    <Piece NumberOfPoints='${pointCount}' NumberOfCells='0'>
      <Points>
        <DataArray type='Float32' Name='Points' NumberOfComponents='3' format='binary'>
        ${float32ArrayToBase64(new Float32Array(pointCount * 3).fill(0))}
        </DataArray>
      </Points>
      <Cells/>
      <PointData>
        <DataArray type='Float32' Name='U' NumberOfComponents='3' format='binary'>
        ${uB64}
        </DataArray>
        <DataArray type='Float32' Name='p' format='binary'>
        ${pB64}
        </DataArray>
      </PointData>
    </Piece>
  </UnstructuredGrid>
</VTKFile>`;
}

const pointCount = 4;
const uValues = new Float32Array([3, 4, 0, 0, 0, 0, 1, 1, 1, 5, 12, 0]);
const pValues = new Float32Array([101325, 101000, 102000, 101500]);
const vtuXml = buildVtuXml(pointCount, uValues, pValues);
console.log('VTU XML contains NumberOfPoints=4:', vtuXml.includes("NumberOfPoints='4'"));
const metrics = parseXmlVtuMetrics(vtuXml);
console.log('metrics:', JSON.stringify(metrics, null, 2));
