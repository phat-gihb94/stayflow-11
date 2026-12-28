-- +goose Up
-- Ngôn ngữ của trang giới thiệu nằm trong danh mục: bật, tắt, xếp thứ tự được. icon là mã nước để vẽ cờ.
ALTER TABLE lookups DROP CONSTRAINT lookups_kind_check;
ALTER TABLE lookups ADD CONSTRAINT lookups_kind_check CHECK (kind IN ('ROOM_STATUS','ROOM_TYPE','SPEC','AMENITY_GROUP','AMENITY','PHOTO_TAG','SOURCE','PURPOSE','EXPENSE','CHANNEL','SOCIAL','LANGUAGE'));
INSERT INTO lookups (kind, position, code, name_vi, name_en, icon, is_system) VALUES
('LANGUAGE', 1, 'vi', 'Việt Nam', 'Vietnam', 'VN', true), ('LANGUAGE', 2, 'en', 'Anh', 'United Kingdom', 'GB', true), ('LANGUAGE', 3, 'ko', 'Hàn Quốc', 'South Korea', 'KR', false),
('LANGUAGE', 4, 'zh', 'Trung Quốc', 'China', 'CN', false), ('LANGUAGE', 5, 'es', 'Tây Ban Nha', 'Spain', 'ES', false), ('LANGUAGE', 6, 'ru', 'Nga', 'Russia', 'RU', false);

-- Bản dịch ngoài tiếng Việt và tiếng Anh (hai thứ tiếng này là cột riêng ở từng bảng).
-- source là câu gốc lúc dịch: câu gốc đổi thì biết bản dịch đã cũ.
CREATE TABLE translations (
  entity    TEXT NOT NULL CHECK (entity IN ('site_content','rooms','room_photos','lookups')),
  entity_id TEXT NOT NULL,
  field     TEXT NOT NULL,
  lang      TEXT NOT NULL,
  text      TEXT NOT NULL,
  source    TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (entity, entity_id, field, lang)
);

-- Khách đang xem trang bằng tiếng gì, để người quản lý biết trả lời bằng tiếng nào.
ALTER TABLE booking_requests ADD COLUMN lang TEXT NOT NULL DEFAULT 'vi';

INSERT INTO translations (entity, entity_id, field, lang, text, source)
SELECT 'lookups', l.id::text, t.field, x.lang, x.text, CASE WHEN t.field = 'unit' THEN l.unit WHEN l.name_en <> '' THEN l.name_en ELSE l.name_vi END
FROM (VALUES
('ROOM_TYPE','STUDIO','name','스튜디오','开间公寓','Estudio','Студия'),
('ROOM_TYPE','ONE_BED','name','침실 1개','一居室','Un dormitorio','Одна спальня'),
('ROOM_TYPE','TWO_BED','name','침실 2개','两居室','Dos dormitorios','Две спальни'),
('PHOTO_TAG','BEDROOM','name','침실','卧室','Dormitorio','Спальня'),
('PHOTO_TAG','BATHROOM','name','욕실','浴室','Baño','Ванная комната'),
('PHOTO_TAG','KITCHEN','name','주방','厨房','Cocina','Кухня'),
('PHOTO_TAG','LIVING','name','거실','客厅','Zona de estar','Гостиная'),
('PHOTO_TAG','BALCONY','name','발코니','阳台','Balcón','Балкон'),
('PHOTO_TAG','VIEW','name','전망','景观','Vistas','Вид из окна'),
('PHOTO_TAG','COMMON','name','공용 공간','公共区域','Zonas comunes','Общие зоны'),
('SPEC','BEDS','name','침대','床','Camas','Кровати'),
('SPEC','BEDROOMS','name','침실','卧室','Dormitorios','Спальни'),
('SPEC','BATHROOMS','name','욕실','浴室','Baños','Ванные комнаты'),
('SPEC','KITCHEN','name','주방','厨房','Cocina','Кухня'),
('SPEC','VIEW','name','전망','景观','Vistas','Вид из окна'),
('SPEC','WINDOW','name','창문','窗户','Ventana','Окно'),
('SPEC','BALCONY','name','발코니 면적','阳台面积','Balcón','Площадь балкона'),
('SPEC','EXTRA_BED','name','추가 침대','加床','Cama supletoria','Дополнительная кровать'),
('SPEC','MIN_STAY','name','최소 숙박','最少入住','Estancia mínima','Минимальный срок'),
('SPEC','PETS','name','반려동물','宠物','Mascotas','Домашние животные'),
('SPEC','SMOKING','name','흡연','吸烟','Fumar','Курение'),
('AMENITY_GROUP','BASIC','name','기본 시설','基本设施','Básico','Основное'),
('AMENITY_GROUP','BATH','name','욕실','浴室','Baño','Ванная комната'),
('AMENITY_GROUP','SLEEP','name','침실 및 세탁','卧室与洗衣','Dormitorio y lavandería','Спальня и стирка'),
('AMENITY_GROUP','KITCHEN','name','주방','厨房','Cocina','Кухня'),
('AMENITY_GROUP','WORK','name','엔터테인먼트 및 업무','娱乐与办公','Ocio y trabajo','Отдых и работа'),
('AMENITY_GROUP','SAFETY','name','안전','安全','Seguridad','Безопасность'),
('AMENITY_GROUP','BUILDING','name','건물','楼宇','Edificio','Здание'),
('AMENITY','WIFI','name','와이파이','无线网络','Wi-Fi','Wi-Fi'),
('AMENITY','AC','name','에어컨','空调','Aire acondicionado','Кондиционер'),
('AMENITY','HOT_WATER','name','온수','热水','Agua caliente','Горячая вода'),
('AMENITY','TOWELS','name','수건','毛巾','Toallas','Полотенца'),
('AMENITY','FAN','name','선풍기','风扇','Ventilador','Вентилятор'),
('AMENITY','SHOWER','name','샤워기','淋浴','Ducha','Душ'),
('AMENITY','BATHTUB','name','욕조','浴缸','Bañera','Ванна'),
('AMENITY','HAIR_DRYER','name','헤어드라이어','吹风机','Secador de pelo','Фен'),
('AMENITY','SHAMPOO','name','샴푸, 바디워시','洗发水、沐浴露','Champú y gel de ducha','Шампунь и гель для душа'),
('AMENITY','WARDROBE','name','옷장','衣柜','Armario','Шкаф для одежды'),
('AMENITY','BLACKOUT','name','암막 커튼','遮光窗帘','Cortinas opacas','Плотные шторы'),
('AMENITY','WASHER','name','세탁기','洗衣机','Lavadora','Стиральная машина'),
('AMENITY','DRYING','name','빨래 건조대','晾衣架','Tendedero','Сушилка для белья'),
('AMENITY','IRON','name','다리미','熨斗','Plancha','Утюг'),
('AMENITY','FRIDGE','name','냉장고','冰箱','Frigorífico','Холодильник'),
('AMENITY','HOB','name','인덕션','电磁炉','Placa de inducción','Индукционная плита'),
('AMENITY','MICROWAVE','name','전자레인지','微波炉','Microondas','Микроволновая печь'),
('AMENITY','KETTLE','name','전기 주전자','电热水壶','Hervidor','Чайник'),
('AMENITY','RICE_COOKER','name','전기밥솥','电饭煲','Arrocera','Рисоварка'),
('AMENITY','COOKWARE','name','조리도구와 식기','锅具和餐具','Utensilios de cocina y vajilla','Посуда для готовки и сервировки'),
('AMENITY','DINING','name','식탁','餐桌','Mesa de comedor','Обеденный стол'),
('AMENITY','TV','name','TV','电视','Televisor','Телевизор'),
('AMENITY','DESK','name','책상','书桌','Escritorio','Рабочий стол'),
('AMENITY','SMOKE_ALARM','name','화재경보기','烟雾报警器','Detector de humo','Датчик дыма'),
('AMENITY','EXTINGUISHER','name','소화기','灭火器','Extintor','Огнетушитель'),
('AMENITY','FIRST_AID','name','구급상자','急救箱','Botiquín','Аптечка'),
('AMENITY','EXIT','name','비상구','紧急出口','Salida de emergencia','Аварийный выход'),
('AMENITY','ELEVATOR','name','엘리베이터','电梯','Ascensor','Лифт'),
('AMENITY','MOTO_PARKING','name','오토바이 주차','摩托车停车位','Aparcamiento para motos','Парковка для мотобайков'),
('AMENITY','CAR_PARKING','name','자동차 주차','汽车停车位','Aparcamiento para coches','Парковка для автомобилей'),
('AMENITY','SELF_CHECKIN','name','셀프 체크인','自助入住','Entrada autónoma','Самостоятельное заселение'),
('AMENITY','ROOFTOP','name','옥상 테라스','屋顶露台','Azotea','Терраса на крыше'),
('AMENITY','CAMERA','name','공용 공간 보안 카메라','公共区域监控摄像头','Cámaras de seguridad en zonas comunes','Камеры в общих зонах'),
('SPEC','MIN_STAY','unit','박','晚','noches','ноч.'),
('SPEC','BALCONY','unit','m²','m²','m²','м²')
) t(kind, code, field, ko, zh, es, ru)
JOIN lookups l ON l.kind = t.kind AND l.code = t.code
CROSS JOIN LATERAL (VALUES ('ko', t.ko), ('zh', t.zh), ('es', t.es), ('ru', t.ru)) x(lang, text);

INSERT INTO translations (entity, entity_id, field, lang, text, source)
SELECT 'site_content', '1', t.field, x.lang, x.text, to_jsonb(s) ->> (t.field || '_en')
FROM (VALUES
('title','하룻밤도, 일 년도 좋습니다.','住一晚，或住一整年。','Quédate una noche o todo un año.','На одну ночь или на целый год.'),
('daily_terms','전기와 수도 요금이 객실 요금에 포함되어 있습니다.'||chr(10)||'여권을 지참해 주세요. 베트남 법에 따라 모든 투숙객을 신고해야 합니다.','房价已含水电费。'||chr(10)||'请携带护照：越南法律要求为每位住客办理住宿登记。','La luz y el agua están incluidas en el precio.'||chr(10)||'Trae tu pasaporte: la ley vietnamita nos obliga a registrar a todos los huéspedes.','Электричество и вода включены в стоимость.'||chr(10)||'Возьмите паспорт: по законам Вьетнама мы регистрируем каждого гостя.'),
('monthly_terms','보증금은 한 달 치이며, 퇴실 시 미납 요금을 뺀 나머지를 돌려드립니다.'||chr(10)||'월 중간에 입주하면 첫 달은 숙박 일수로만 계산합니다.'||chr(10)||'전기와 수도는 객실별 계량기로 매달 청구합니다.','押金为一个月房租，退房时扣除未付费用后退还。'||chr(10)||'月中入住，首月按实际晚数计费。'||chr(10)||'水电按各房间独立电表、水表每月结算。','Fianza de un mes, que se devuelve a la salida tras descontar lo pendiente.'||chr(10)||'Si entras a mitad de mes, el primer mes se cobra por noches.'||chr(10)||'La luz y el agua se miden por habitación y se facturan cada mes.','Залог в размере месячной оплаты возвращается при выезде за вычетом задолженности.'||chr(10)||'При заезде в середине месяца первый месяц считается по ночам.'||chr(10)||'Электричество и вода оплачиваются ежемесячно по счётчикам номера.'),
('house_rules','모든 투숙객은 거주 신고를 위해 신분증을 제시해야 합니다.'||chr(10)||'추가로 숙박할 손님이 있으면 미리 알려 주세요.'||chr(10)||'22:00부터 07:00까지는 조용히 해 주세요.'||chr(10)||'실내 흡연, 불법 물품, 폭발성 물품은 금지입니다.'||chr(10)||'외출할 때 문을 잠그고, 출입 비밀번호를 다른 사람에게 알려 주지 마세요.'||chr(10)||'파손이나 분실 시 실제 비용을 청구합니다.','所有住客须出示证件以办理住宿登记。'||chr(10)||'如有额外客人过夜，请提前告知。'||chr(10)||'22:00 至 07:00 请保持安静。'||chr(10)||'禁止在室内吸烟，禁止携带违禁品和易燃易爆品。'||chr(10)||'外出请锁门，请勿将门锁密码告诉他人。'||chr(10)||'物品损坏或丢失按实际价值赔偿。','Todos los huéspedes deben mostrar su documento para el registro de residencia.'||chr(10)||'Avísanos con antelación si se queda alguien más a dormir.'||chr(10)||'Silencio de 22:00 a 07:00.'||chr(10)||'Prohibido fumar y traer artículos ilegales o explosivos.'||chr(10)||'Cierra al salir y no compartas el código de la puerta.'||chr(10)||'Los daños o pérdidas se cobran a su coste real.','Все гости предъявляют документы для регистрации проживания.'||chr(10)||'Заранее сообщайте о дополнительных гостях на ночь.'||chr(10)||'Соблюдайте тишину с 22:00 до 07:00.'||chr(10)||'Курение в номере, запрещённые и взрывоопасные предметы не допускаются.'||chr(10)||'Уходя, закрывайте дверь и никому не сообщайте код от неё.'||chr(10)||'Порча или утрата имущества возмещается по фактической стоимости.')
) t(field, ko, zh, es, ru)
CROSS JOIN site_content s
CROSS JOIN LATERAL (VALUES ('ko', t.ko), ('zh', t.zh), ('es', t.es), ('ru', t.ru)) x(lang, text);

-- +goose Down
DROP TABLE translations;
ALTER TABLE booking_requests DROP COLUMN lang;
DELETE FROM lookups WHERE kind = 'LANGUAGE';
