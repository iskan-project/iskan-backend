import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../src/generated/prisma/client';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL is missing');
}

const prisma = new PrismaClient({
  adapter: new PrismaMariaDb(databaseUrl),
});

// Approximate locality centers only. Leave unverified areas off the map.
const areaCenters: Record<string, [number, number]> = {
  Gaza: [31.502, 34.467],
  Jabalia: [31.528, 34.483],
  'Beit Lahia': [31.55, 34.5],
  'Beit Hanoun': [31.539, 34.537],
  'Khan Yunis': [31.344, 34.303],
  Rafah: [31.273, 34.259],
  'Deir Al-Balah': [31.419, 34.352],
  'Al-Mughraqa': [31.468, 34.41],
  'Al-Musaddar': [31.414, 34.375],
  'Wadi Al-Salqa': [31.388, 34.356],
  'Al-Qarara': [31.373, 34.339],
  'Bani Suheila': [31.343, 34.325],
  'Abasan Al-Kabira': [31.323, 34.347],
  Khuzaa: [31.307, 34.361],
  'Al-Nuseirat Camp': [31.448, 34.393],
  'Al-Bureij Camp': [31.44, 34.403],
};

const governorates = [
  { nameAr: 'شمال غزة', nameEn: 'North Gaza' },
  { nameAr: 'غزة', nameEn: 'Gaza' },
  { nameAr: 'دير البلح', nameEn: 'Deir Al-Balah' },
  { nameAr: 'خان يونس', nameEn: 'Khan Yunis' },
  { nameAr: 'رفح', nameEn: 'Rafah' },
];

// Initial catalog of Gaza Strip localities and neighborhoods.
// Localities: Palestinian Central Bureau of Statistics (PCBS).
// Additional neighborhoods: municipal catalogs and published geographic references.
// This catalog is a starting point and does not represent every small neighborhood.
const areasByGovernorate: Record<string, [string, string][]> = {
  'شمال غزة': [
    ['أم النصر', 'Umm Al-Nasr'],
    ['بيت لاهيا', 'Beit Lahia'],
    ['بيت حانون', 'Beit Hanoun'],
    ['مخيم جباليا', 'Jabalia Camp'],
    ['جباليا', 'Jabalia'],

    // أحياء بيت لاهيا
    ['السلاطين', 'Al-Salatin'],
    ['العطاطرة', 'Al-Atatra'],
    ['أصلان', 'Aslan'],
    ['الحارة الغربية', 'Western Quarter'],
    ['مدينة الشيخ زايد', 'Sheikh Zayed City'],
    ['الحارة الشرقية', 'Eastern Quarter'],
    ['حارة فدعوس', 'Fadous Quarter'],
    ['حي السلام - بيت لاهيا', 'Al-Salam - Beit Lahia'],
    ['أم الفحم', 'Umm Al-Fahm'],
    ['الفردوس', 'Al-Firdaws'],
    ['المنشية', 'Al-Manshiya'],
    ['حارة الخزان', 'Al-Khazan Quarter'],
    ['مشروع بيت لاهيا', 'Beit Lahia Project'],
    ['حارة الغبون', 'Al-Ghaboun Quarter'],

    // مناطق جباليا
    ['جباليا النزلة', 'Jabalia Al-Nazla'],
    ['تل الزعتر', 'Tal Al-Zaatar'],
    ['الفالوجا', 'Al-Faluja'],
    ['الصفطاوي', 'Al-Saftawi'],

    // أحياء بيت حانون
    ['حي أبو غزالة', 'Abu Ghazala'],
    ['زمو', 'Zemmo'],
    ['حي المصريين', 'Al-Masreen'],
    ['الفراطة', 'Al-Farata'],
    ['حي الزيتون - بيت حانون', 'Al-Zaytoun - Beit Hanoun'],
    ['البلد - بيت حانون', 'Al-Balad - Beit Hanoun'],
    ['حي الأمل - بيت حانون', 'Al-Amal - Beit Hanoun'],
    ['حي أبو رحمة', 'Abu Rahma'],
  ],

  غزة: [
    ['غزة', 'Gaza'],
    ['مخيم الشاطئ', 'Al-Shati Camp'],
    ['الزهراء', 'Al-Zahra'],
    ['المغراقة', 'Al-Mughraqa'],
    ['جحر الديك', 'Juhor Al-Dik'],

    // أحياء مدينة غزة
    ['البلدة القديمة', 'Old City'],
    ['الشجاعية', 'Al-Shujaeeya'],
    ['الدرج', 'Al-Daraj'],
    ['الزيتون', 'Al-Zaytoun'],
    ['الرمال الشمالي', 'North Al-Rimal'],
    ['الرمال الجنوبي', 'South Al-Rimal'],
    ['التفاح الشرقي', 'East Al-Tuffah'],
    ['التفاح الغربي', 'West Al-Tuffah'],
    ['تل الهوى', 'Tal Al-Hawa'],
    ['الشيخ رضوان', 'Sheikh Radwan'],
    ['الشيخ عجلين', 'Sheikh Ajlin'],
    ['النصر', 'Al-Nasr'],
    ['الصبرة', 'Al-Sabra'],
    ['المنارة', 'Al-Manara'],
    ['الشاطئ الشمالي', 'North Al-Shati'],
    ['الشاطئ الجنوبي', 'South Al-Shati'],
    ['اليرموك', 'Al-Yarmouk'],
  ],

  'دير البلح': [
    ['النصيرات', 'Al-Nuseirat'],
    ['مخيم النصيرات', 'Al-Nuseirat Camp'],
    ['البريج', 'Al-Bureij'],
    ['مخيم البريج', 'Al-Bureij Camp'],
    ['الزوايدة', 'Al-Zawayda'],
    ['دير البلح', 'Deir Al-Balah'],
    ['مخيم دير البلح', 'Deir Al-Balah Camp'],
    ['المغازي', 'Al-Maghazi'],
    ['مخيم المغازي', 'Al-Maghazi Camp'],
    ['المصدر', 'Al-Musaddar'],
    ['وادي السلقا', 'Wadi Al-Salqa'],

    // أحياء دير البلح
    ['حي البلد', 'Al-Balad'],
    ['البصة', 'Al-Bassa'],
    ['حي السلام', 'Al-Salam'],
    ['البروك', 'Al-Barouk'],
    ['بشارة', 'Bishara'],
    ['البركة', 'Al-Baraka'],
    ['أبو أسد', 'Abu Assad'],
    ['الحدبة', 'Al-Hadaba'],
    ['أم ظهير', 'Umm Dhuhair'],
    ['المطاين', 'Al-Matayin'],
    ['أبو عريف', 'Abu Arif'],
    ['بوبع', 'Bouba'],
    ['الحكر', 'Al-Hekr'],
    ['القرعان', 'Al-Qaraan'],
    ['الكرامة', 'Al-Karama'],
    ['حي صلاح الدين', 'Salah Al-Din'],
  ],

  'خان يونس': [
    ['خان يونس', 'Khan Yunis'],
    ['مخيم خان يونس', 'Khan Yunis Camp'],
    ['القرارة', 'Al-Qarara'],
    ['بني سهيلا', 'Bani Suheila'],
    ['عبسان الجديدة', 'Abasan Al-Jadida'],
    ['عبسان الكبيرة', 'Abasan Al-Kabira'],
    ['خزاعة', 'Khuzaa'],
    ['الفخاري', 'Al-Fukhari'],

    // أحياء مدينة خان يونس
    ['مركز المدينة', 'City Center'],
    ['الشيخ ناصر', 'Sheikh Nasser'],
    ['البطن السمين', 'Al-Batn Al-Sameen'],
    ['الأمل', 'Al-Amal'],
    ['معن', 'Maan'],
    ['جورة اللوت', 'Jorat Al-Lout'],
    ['قيزان النجار', 'Qizan Al-Najjar'],
    ['قيزان أبو رشوان', 'Qizan Abu Rashwan'],
    ['قاع القرين', 'Qaa Al-Qurain'],
    ['المنارة', 'Al-Manara'],
    ['المحطة', 'Al-Mahatta'],
    ['الكتيبة', 'Al-Katiba'],
    ['السطر', 'Al-Satar'],
    ['الجلاء', 'Al-Jalaa'],
    ['النصر', 'Al-Nasr'],
    ['التحرير', 'Al-Tahrir'],
    ['المواصي الجنوبي', 'South Al-Mawasi'],
    ['السلام', 'Al-Salam'],
    ['المواصي الشمالي', 'North Al-Mawasi'],
  ],

  رفح: [
    ['رفح', 'Rafah'],
    ['مخيم رفح', 'Rafah Camp'],
    ['النصر', 'Al-Nasr'],
    ['الشوكة', 'Al-Shoka'],

    // أحياء رفح
    ['المواصي', 'Al-Mawasi'],
    ['تل السلطان', 'Tal Al-Sultan'],
    ['الشابورة', 'Al-Shaboura'],
    ['رفح الغربية', 'West Rafah'],
    ['الحشاش', 'Al-Hashash'],
    ['البرازيل', 'Al-Brazil'],
    ['خربة العدس', 'Khirbet Al-Adas'],
    ['السلام', 'Al-Salam'],
    ['الجنينية', 'Al-Junainah'],
    ['البيوك', 'Al-Bayouk'],
    ['الحي الإداري', 'Administrative Quarter'],
    ['تبة زارع', 'Tabbat Zare'],
    ['الزهور', 'Al-Zohour'],
    ['أم صبح', 'Umm Subh'],
    ['المحررات', 'Al-Muharrarat'],
  ],
};

async function main() {
  let areaCount = 0;

  for (const governorate of governorates) {
    const savedGovernorate = await prisma.governorate.upsert({
      where: { nameAr: governorate.nameAr },
      update: { nameEn: governorate.nameEn },
      create: governorate,
    });

    const areas = areasByGovernorate[governorate.nameAr] ?? [];

    for (const [nameAr, nameEn] of areas) {
      const area = await prisma.area.upsert({
        select: { id: true },
        where: {
          governorateId_nameAr: {
            governorateId: savedGovernorate.id,
            nameAr,
          },
        },
        update: { nameEn },
        create: {
          nameAr,
          nameEn,
          governorateId: savedGovernorate.id,
        },
      });

      const center = areaCenters[nameEn];
      if (center) {
        await prisma.area.updateMany({
          where: { id: area.id, latitude: null, longitude: null },
          data: { latitude: center[0], longitude: center[1] },
        });
      }
      areaCount++;
    }
  }

  console.log(`Seeded ${governorates.length} governorates`);
  console.log(`Seeded ${areaCount} areas`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
