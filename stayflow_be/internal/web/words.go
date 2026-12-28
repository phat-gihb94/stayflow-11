package web

// words là bản dịch của các câu có sẵn trong web.go, theo câu tiếng Anh.
var words = map[string]map[string]string{
	"room": {"ko": "객실", "zh": "房间", "es": "habitación", "ru": "номер"},
	"%d m², up to %d guests, from %s per night": {
		"ko": "%d m², 최대 %d명, 1박 %s부터", "zh": "%d 平方米，最多 %d 人，每晚 %s 起", "es": "%d m², hasta %d huéspedes, desde %s por noche", "ru": "%d м², до %d гостей, от %s за ночь"},
	"From ":    {"ko": "최저 ", "zh": "低至 ", "es": "Desde ", "ru": "От "},
	"Monthly ": {"ko": "월 요금 ", "zh": "月租 ", "es": "Por mes ", "ru": "За месяц "},
	", serviced apartments by the night or month": {
		"ko": ", 1박부터 월 단위까지 서비스 아파트", "zh": "，按晚或按月出租的服务式公寓", "es": ", apartamentos con servicios por noche o por mes", "ru": ", апартаменты посуточно и помесячно"},
	"%d private apartments from %s per night.": {
		"ko": "독립형 아파트 %d실, 1박 %s부터.", "zh": "%d 间独立公寓，每晚 %s 起。", "es": "%d apartamentos independientes desde %s por noche.", "ru": "Отдельных апартаментов: %d, от %s за ночь."},
	"About us":              {"ko": "소개", "zh": "关于我们", "es": "Sobre nosotros", "ru": "О нас"},
	"Questions and answers": {"ko": "자주 묻는 질문", "zh": "常见问题", "es": "Preguntas frecuentes", "ru": "Вопросы и ответы"},
	"Blog":                  {"ko": "블로그", "zh": "博客", "es": "Blog", "ru": "Блог"},
	"Notes from the building: rooms, the neighbourhood and practical tips for your stay.": {
		"ko": "객실과 동네 이야기, 머무는 동안 도움이 되는 정보를 전합니다.", "zh": "关于房间、周边和住宿的实用信息。", "es": "Notas sobre las habitaciones, el barrio y consejos prácticos para tu estancia.", "ru": "Заметки о номерах, районе и полезные советы для проживания."},
}
