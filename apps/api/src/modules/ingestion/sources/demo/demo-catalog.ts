/**
 * Вымышленный ассортимент. Сценарии подобраны так, чтобы в данных были типичные
 * проблемы: убыточная площадка, дорогая реклама, дефицит, залежи, возвраты.
 */
export interface DemoChannel {
  price: number;
  /** Среднее число заказов в день */
  rate: number;
  commission: number;
  /** Доставка единицы, рубли */
  logistics: number;
  ads: number;
  returns: number;
  firstBatch: number;
  /** Сколько дней продаж покрывает одна закупка; 0 - больше не закупаем */
  batchDays: number;
  /** При каком запасе (в днях продаж) заказываем новую партию */
  reorderAtDays: number;
}

export interface DemoProduct {
  sku: string;
  name: string;
  category: string;
  leadTimeDays: number;
  cost: number;
  ozon: DemoChannel;
  wb: DemoChannel;
}

type Overrides = Partial<DemoChannel>;

function product(
  sku: string, name: string, category: string, leadTimeDays: number,
  cost: number, price: number, rate: number, ozon: Overrides = {}, wb: Overrides = {},
): DemoProduct {
  const base: DemoChannel = {
    price, rate, commission: 0.17, logistics: 60 + price * 0.025, ads: 0.07, returns: 0.04,
    firstBatch: Math.round(rate * 50), batchDays: 45, reorderAtDays: leadTimeDays * 1.6,
  };
  return {
    sku, name, category, leadTimeDays, cost,
    ozon: { ...base, ...ozon },
    wb: { ...base, price: Math.round(price * 0.97), rate: rate * 1.2, commission: 0.195, returns: 0.06, ...wb,
      firstBatch: wb.firstBatch ?? Math.round((wb.rate ?? rate * 1.2) * 50) },
  };
}

export const DEMO_PRODUCTS: DemoProduct[] = [
  product('KTL-017', 'Чайник электрический 1,7 л', 'Кухня', 21, 890, 2490, 3.4),
  product('BLN-600', 'Блендер погружной 600 Вт', 'Кухня', 21, 1120, 2990, 2.1),
  product('SCL-005', 'Весы кухонные до 5 кг', 'Кухня', 14, 310, 990, 4.6),
  product('CNT-012', 'Контейнеры для еды, 12 шт.', 'Кухня', 14, 420, 1290, 3.8, {}, { returns: 0.03 }),
  product('KNF-006', 'Набор ножей с подставкой', 'Кухня', 28, 980, 2790, 1.3, { ads: 0.27 }),
  product('MUG-350', 'Термокружка 350 мл', 'Кухня', 14, 360, 1190, 4.1, {}, { reorderAtDays: 5 }),
  product('LMP-DSK', 'Лампа настольная с диммером', 'Дом', 21, 760, 2190, 2.3),
  product('ORG-006', 'Органайзеры для ящиков, 6 шт.', 'Дом', 14, 290, 890, 3.9),
  product('BLK-200', 'Плед вязаный 150x200', 'Дом', 28, 940, 2590, 1.7, {}, { returns: 0.2 }),
  product('HUM-004', 'Увлажнитель воздуха 4 л', 'Дом', 28, 1450, 3890, 2.6, { reorderAtDays: 12 }),
  product('CHR-ERG', 'Кресло компьютерное', 'Дом', 35, 5200, 9900, 0.7, { logistics: 780 }, { logistics: 1890, ads: 0.11 }),
  product('RCK-004', 'Стеллаж металлический, 4 полки', 'Дом', 28, 1890, 3690, 0.9, { logistics: 420 }, { logistics: 890 }),
  product('MAT-YGA', 'Коврик для йоги 6 мм', 'Спорт', 21, 380, 1290, 2.8),
  product('DMB-020', 'Гантели разборные 20 кг', 'Спорт', 28, 2350, 4890, 0.8, { logistics: 390 }, { logistics: 640 }),
  product('RPE-001', 'Скакалка со счётчиком', 'Спорт', 14, 190, 690, 2.4, { ads: 0.12 }, { ads: 0.24 }),
  product('BTL-750', 'Бутылка для воды 750 мл', 'Спорт', 14, 210, 790, 4.4),
  product('CHG-065', 'Зарядное устройство 65 Вт', 'Электроника', 21, 790, 2290, 3.1, {}, { returns: 0.09 }),
  product('CBL-002', 'Кабель USB-C 2 м', 'Электроника', 14, 95, 490, 6.8),
  product('HUB-007', 'USB-хаб 7 в 1', 'Электроника', 21, 980, 2690, 1.5),
  product('SPK-010', 'Колонка портативная 10 Вт', 'Электроника', 28, 1240, 2990, 0.9,
    { firstBatch: 380, batchDays: 0, returns: 0.07 }, { firstBatch: 420, batchDays: 0, rate: 1.0, returns: 0.18 }),
  product('CAM-IP2', 'Камера видеонаблюдения', 'Электроника', 28, 1380, 3490, 1.4),
  product('FAN-USB', 'Вентилятор настольный USB', 'Электроника', 21, 340, 1090, 0.5,
    { firstBatch: 260, batchDays: 0 }, { firstBatch: 300, batchDays: 0, rate: 0.6 }),
];

/** Внешние ID разные на каждой площадке: связь с нашим артикулом хранит справочник */
export const ozonSku = (index: number): number => 1_480_200_100 + index * 37;
export const wbNmId = (index: number): number => 214_500_300 + index * 53;
