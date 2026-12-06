import type { HullClass } from '../../../shared/src/balance';

export interface AssetMeta {
  key: string;
  hull: HullClass;
  cls: string;
  role: string;
  /** 原始 Sketchfab 模型名 */
  source: string;
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
  tris: string;
  note: string;
}

export const MANIFEST: AssetMeta[] = [
  {
    key: 'Frigate_AH350',
    hull: 'frigate',
    cls: '护卫舰 FRIGATE',
    role: '侦察 / 电子战 / 开视野',
    source: 'Paris Class Heavy Frigate - Halo',
    author: 'ForkyForklift',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://sketchfab.com/3d-models/paris-class-heavy-frigate-halo-117097add6ff421d8607ae4ac519b66f',
    tris: '79.8k',
    note: '紧凑舰体 + 外露骨架 + 双喷口，传感器桅杆明显',
  },
  {
    key: 'Destroyer_KV091',
    hull: 'destroyer',
    cls: '驱逐舰 DESTROYER',
    role: '导弹压制 / 点防御',
    source: 'Homeworld - Taiidan Destroyer',
    author: 'jjm1',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://sketchfab.com/3d-models/homeworld-taiidan-destroyer-bbc7a250086b43f18c053dfb9f56b4b9',
    tris: '892.6k',
    note: '修长舰体 + 脊背炮塔列 + 多喷口集群',
  },
  {
    key: 'Cruiser_NX770',
    hull: 'cruiser',
    cls: '巡洋舰 CRUISER',
    role: '线列火力 / 侧舷炮击',
    source: 'Space Battleship Aquamarine',
    author: 'Kai Xiang',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://sketchfab.com/3d-models/space-battleship-aquamarine-c508be042d9a4d358359623f6be34bc3',
    tris: '113.1k',
    note: '宽大舰体 + 厚重装甲带 + 舷侧武器基座',
  },
  {
    key: 'Battlecruiser_DR500',
    hull: 'battlecruiser',
    cls: '战列巡洋舰 BATTLECRUISER',
    role: '突破 / 主炮集火',
    source: 'Homeworld - Vaygr Battlecruiser',
    author: 'jjm1',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://sketchfab.com/3d-models/homeworld-vaygr-battlecruiser-037dd04dfda54313a15fd9d33c0d5bbd',
    tris: '1.2M',
    note: '超长舰体 + 分层重甲 + 巨型主炮',
  },
  {
    key: 'Carrier_SC880',
    hull: 'carrier',
    cls: '航空母舰 CARRIER',
    role: '舰载机投放 / 机库补给',
    source: 'Carrier Spaceship',
    author: 'Pedram Ashoori',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://sketchfab.com/3d-models/carrier-spaceship-64828088cc714366b6298a47ddd371c9',
    tris: '318.4k',
    note: '扁平宽体 + 机库开口 + 飞行甲板',
  },
];
