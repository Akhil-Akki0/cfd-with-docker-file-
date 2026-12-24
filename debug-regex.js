const vtuText = `<?xml version='1.0'?>
<VTKFile type='UnstructuredGrid' version='0.1'>
  <UnstructuredGrid>
    <Piece NumberOfPoints='4' NumberOfCells='0'>
      <Points>
        <DataArray type='Float32' Name='Points' NumberOfComponents='3' format='binary'>
        AAAA
        </DataArray>
      </Points>
      <Cells/>
      <PointData>
        <DataArray type='Float32' Name='U' NumberOfComponents='3' format='binary'>
        BBBB
        </DataArray>
        <DataArray type='Float32' Name='p' format='binary'>
        CCCC
        </DataArray>
      </PointData>
    </Piece>
  </UnstructuredGrid>
</VTKFile>`;
const pieceMatch = vtuText.match(/<Piece[^>]*NumberOfPoints=["'](\d+)["']/i);
console.log('pieceMatch:', pieceMatch);
if (pieceMatch) {
  console.log('pointCount:', parseInt(pieceMatch[1], 10));
}
