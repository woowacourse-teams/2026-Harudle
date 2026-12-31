import { Route, Routes } from 'react-router';
import VillageScreen from './VillageScreen';

// 산타마을 크리스마스 이벤트. 이벤트가 끝나면 이 폴더와 App.tsx의 경로 하나를 지운다.
// /village/new와 /village/:villageId를 같은 화면으로 두어, 마을을 만든 뒤 주소가 바뀌어도 3D 장면을 다시 짓지 않는다.
const SantaVillageRoutes = () => (
  <Routes>
    <Route path=":villageId" element={<VillageScreen />} />
  </Routes>
);

export default SantaVillageRoutes;
