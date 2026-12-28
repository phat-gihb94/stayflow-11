// Hướng dẫn sử dụng cho từng màn hình. Thêm màn mới thì thêm một mục ở đây (Page bắt buộc có guide).
interface Guide { title: string; intro: string; steps: string[]; notes?: string[]; links?: { label: string; href: string }[] }

const make = <K extends string>(g: Record<K, Guide>) => g;

export const guides = make({
  dashboard: {
    title: "Tổng quan", intro: "Nhìn nhanh tình hình trong ngày: phòng nào có khách, ai sắp tới, tiền còn phải thu và những việc cần làm.",
    steps: ["Xem mục Cần làm trước: đó là các việc dễ quên như khai báo lưu trú, khách ở quá ngày, hóa đơn quá hạn, hợp đồng sắp hết hạn.", "Bấm vào một dòng để mở đúng màn xử lý việc đó.", "Ghi chú chung là chỗ nhắn cho cả nhà: bấm Thêm ghi chú để viết, làm xong thì bấm Xong. Mọi người dùng app đều đọc được, nên đừng ghi mật khẩu hay số giấy tờ của khách.", "Mỗi ô ở Các phòng lúc này có giá: phòng có khách là giá khách đang trả, phòng trống là giá đêm nay. Ô tím là phòng trống đã có người đặt, kèm ngày khách đến.", "Bấm Phân tích để xem chỉ số theo khoảng ngày: chọn nhanh Tháng này, Quý trước hoặc tự chọn hai ngày. Mỗi chỉ số có so sánh với kỳ liền trước.", "Bấm Lịch sử thu chi để xem từng khoản tiền vào, tiền ra trong khoảng ngày đó. Nút Xuất Excel lấy đủ cả hai phần.", "Bấm Xuất Excel ở Hôm nay để tải file tổng: trang đầu là dashboard có biểu đồ, các trang sau là số liệu từng phần."],
    notes: ["Biểu đồ 30 ngày tới chỉ đếm phòng đã có người đặt. Phần trống phía trên là phòng còn bán được.", "Doanh thu tính theo tiền đã thu, theo ngày thu. Tiền cọc dài hạn chưa phải doanh thu.", "Giá trung bình một đêm chỉ tính khách theo đêm. Thu trên mỗi đêm có thể bán chia cả cho đêm trống, nên cho biết giá và công suất cùng lúc.", "Đặt phòng mới tính theo ngày tạo, còn công suất tính theo đêm khách ở, nên hai số không khớp nhau là bình thường.", "Sắp đến và sắp đi: khách theo đêm xem trước 7 ngày, khách theo tháng sắp hết hợp đồng xem trước 30 ngày.", "Khối nào bạn không có quyền xem sẽ không hiện."],
  },
  building: {
    title: "Sơ đồ tòa nhà", intro: "Mỗi ô cửa sổ là một phòng. Màu và chữ cho biết trạng thái; cửa sổ sáng đèn là đang có khách. Góc phải mỗi ô là giá: khách đang trả bao nhiêu, hoặc giá đêm nay nếu phòng trống.",
    steps: ["Bấm vào phòng để mở chi tiết và các nút thao tác. Cột bên cạnh liệt kê phòng cần để ý hôm nay.", "Phòng trống: bấm Đặt phòng này. Phòng có khách: bấm Mở đặt phòng để thu tiền, gia hạn hoặc trả phòng.", "Phòng chờ dọn: bấm Bắt đầu dọn để người khác biết, dọn xong thì bấm Đã dọn xong.", "Bấm Đổi tình trạng để ghi việc khác như chờ kiểm tra, hỏng nhẹ vẫn cho thuê.", "Bấm Xem ảnh, thông số, tiện ích để mở trang chi tiết của phòng.", "Cần sửa chữa, sơn lại hoặc phun thuốc thì bấm Khóa để bảo trì, chọn khoảng ngày và ghi lý do."],
    notes: ["Có khách và Đã đặt trước lấy từ đặt phòng, không sửa tay được. Phòng đã đặt trước mà chưa dọn thì đếm ở cả hai mục trong chú giải.", "Đổi tình trạng chỉ để nhắc nhau, không chặn đặt phòng. Muốn chặn thì bấm Khóa để bảo trì.", "Tên, màu và danh sách tình trạng sửa ở Danh mục.", "Mã cửa chỉ hiện khi bấm Xem mã cửa và bạn có quyền."],
  },
  calendar: {
    title: "Lịch phòng", intro: "Mỗi hàng là một phòng, mỗi cột là một đêm. Thanh màu là khoảng khách ở.",
    steps: ["Dùng nút mũi tên để lùi hoặc tới, bấm Hôm nay để quay về.", "Bấm vào thanh màu để mở đặt phòng.", "Bấm vào ô trống để đặt phòng từ ngày đó."],
    notes: ["Khách trả phòng ngày nào thì khách mới nhận được ngay trong ngày đó.", "Dấu chấm vàng là ngày có giá riêng."],
  },
  bookings: {
    title: "Đặt phòng", intro: "Chia theo việc cần làm: ai tới hôm nay, ai sắp đến, ai đang ở, ai đã xong.",
    steps: ["Nhận phòng: khách hẹn hôm nay hoặc đã trễ hẹn. Bấm Nhận phòng ở cuối dòng để mở luôn phiếu nhận phòng, ghi số điện nước và tiền cọc.", "Sắp đến: khách hẹn những ngày sau. Khách tới trước hẹn thì bấm Khách đến sớm, app dời ngày nhận về hôm nay nếu phòng còn trống.", "Đang ở: ai sắp trả phòng đứng trước. Bấm Trả phòng để kiểm tra phòng và quyết toán.", "Lịch sử: đã trả phòng, đã hủy, không tới. Chọn được khoảng ngày.", "Ô tìm kiếm tìm trong mọi danh sách: tên khách, số phòng, mã đặt phòng, mã trên Agoda hoặc Booking.com.", "Bấm vào một dòng để xem chi tiết và thao tác."],
    notes: ["Hệ thống tự chặn hai khách trùng phòng trùng ngày, kể cả khi hai người bấm lưu cùng lúc.", "Ký tự đầu của mã cho biết khách từ đâu, như AG là Agoda. Sửa ở Danh mục, mục Khách đến từ."],
  },
  newBooking: {
    title: "Tạo đặt phòng", intro: "Đặt một phòng, hoặc nhiều phòng cùng lúc cho một đoàn.",
    steps: ["Chọn Theo đêm hoặc Theo tháng, rồi chọn ngày nhận và ngày trả.", "Khách từ Agoda, Booking.com, Airbnb: chọn đúng kênh rồi chép mã đặt phòng của kênh vào ô bên cạnh. Mã đã nhập rồi thì app báo, để không tạo hai lần.", "Chọn phòng. Chọn từ hai phòng trở lên là đặt theo đoàn, các phòng có chung mã đoàn.", "Chọn khách cũ hoặc nhập khách mới. Khách mới cần họ tên và số điện thoại hoặc email. Tải ảnh căn cước hoặc hộ chiếu ngay tại đây; căn cước rõ mã QR, hộ chiếu rõ hai dòng mã ở cuối trang thì các ô tự điền.", "Kiểm tra tiền. Bấm vào giá từng đêm để sửa nếu đã thỏa thuận giá khác.", "Bấm Lưu đặt phòng."],
    notes: ["Giá lấy theo thứ tự: giá sửa tay, giá riêng của ngày lễ, giá cuối tuần, giá ngày thường.", "Tháng lẻ của khách dài hạn tính theo số đêm: tới 7 đêm 25%, tới 14 đêm 50%, tới 21 đêm 75%, trên nữa 100%. Có thể đổi trong Cấu hình."],
  },
  requests: {
    title: "Yêu cầu đặt phòng", intro: "Khách gửi từ mẫu trên trang giới thiệu. Đây mới là câu hỏi, chưa giữ phòng.",
    steps: ["Gọi hoặc nhắn cho khách theo thông tin liên hệ, rồi bấm Đã liên hệ.", "Khách đồng ý: bấm Tạo đặt phòng. Ngày, tên và lời nhắn được điền sẵn, bạn chọn phòng rồi lưu. Khách để lại KakaoTalk, WeChat thì tài khoản nằm ở ghi chú; hãy hỏi thêm số điện thoại hoặc email.", "Không nhận được khách: bấm Bỏ qua."],
    notes: ["Khách ở nước ngoài chọn ngày theo giờ Việt Nam.", "Các kênh khách chọn được (điện thoại, Zalo, WhatsApp, KakaoTalk...) sửa ở Danh mục, mục Kênh liên lạc.", "Người không có quyền xem giấy tờ khách sẽ không thấy số liên hệ.", "Yêu cầu không thành đặt phòng tự xóa sau 90 ngày."],
  },
  services: {
    title: "Dịch vụ", intro: "Hai loại: phí cố định mỗi tháng của khách dài hạn, và dịch vụ dùng lần nào tính lần đó.",
    steps: ["Các dịch vụ thường gặp có sẵn nhưng đang tắt vì chưa có giá. Bấm Nhập giá, điền giá rồi lưu là dùng được.", "Phí tháng (Internet, rác, gửi xe): bật Tự điền thì đặt phòng theo tháng mới sẽ có sẵn khoản này. Khách đang ở thì mở đặt phòng, bấm Phí hằng tháng để thêm.", "Dịch vụ theo lần (giặt ủi, đưa đón): mở đặt phòng, bấm Thêm khoản, chọn dịch vụ, nhập số lượng.", "Nước uống, mì ly: nhập hàng ở Kho, rồi cũng bấm Thêm khoản để bán. App tự trừ kho.", "Dịch vụ chỉ có ở vài phòng thì chọn Chỉ một số phòng."],
    notes: ["Khách theo đêm: khoản thêm vào thẳng hóa đơn. Khách theo tháng: nằm chờ tới phiếu kế tiếp.", "Phí tháng tính trọn tháng, kể cả tháng đầu ở lẻ ngày. Muốn giảm thì thêm một khoản giảm giá.", "Đổi giá hoặc tắt dịch vụ không ảnh hưởng khoản đã tính và khách đang có phí đó.", "Thuê xe máy cần giấy phép và bằng lái hợp lệ, nên giới thiệu bên cho thuê thay vì tự giao xe."],
  },
  guestMessages: {
    title: "Gửi khách", intro: "Tin nhắn mẫu và trang thông tin riêng cho từng khách.",
    steps: ["Điền Wi-Fi, link bản đồ, liên hệ khẩn cấp, nội quy bằng hai thứ tiếng.", "Sửa các tin nhắn mẫu cho hợp cách nói của bạn. Phần trong ngoặc nhọn được điền tự động.", "Chọn Dùng khi cho từng mẫu: khách sắp đến, còn nợ tiền, sắp trả phòng, sắp hết hạn hợp đồng.", "Mở một đặt phòng, bấm Nhắn khách. Mẫu đang cần đứng đầu. Chép tin nhắn, hoặc tạo link kèm mã QR."],
    notes: ["App không tự gửi tin. Bạn chép rồi dán vào Zalo, WhatsApp.", "Mật khẩu Wi-Fi chỉ hiện cho khách sau khi nhận phòng.", "Link hết hạn một ngày sau khi trả phòng và thu hồi được bất cứ lúc nào. Mã cửa không nằm trong trang này."],
  },
  booking: {
    title: "Chi tiết đặt phòng", intro: "Mọi việc của một lần ở: nhận phòng, thêm khách, phát sinh, gia hạn, chuyển phòng, trả phòng.",
    steps: ["Khách tới: bấm Nhận phòng. Khách theo tháng phải ghi số điện, số nước và tiền cọc.", "Thêm đủ người ở cùng trong mục Khách, để khai báo lưu trú đúng.", "Có đồ uống, giặt ủi, hư hỏng: bấm Thêm khoản.", "Trước khi khách đi: bấm Kiểm tra tài sản, chỉ bấm vào món hỏng hoặc mất. Tiền đền và việc bảo trì tự lập.", "Khách đi: bấm Trả phòng, xem bản quyết toán rồi xác nhận. Phòng tự chuyển sang Chờ dọn.", "Khách trả phòng rồi: Thao tác khác, Gửi quyết toán qua email để gửi bản tổng kết kèm PDF.", "Bấm In để mở phiếu xác nhận đặt phòng, phiếu đăng ký lưu trú, biên bản bàn giao phòng và tài sản, hợp đồng (khách theo tháng) hoặc bảng quyết toán. Biên nhận cọc in ở từng dòng trong Sổ tiền cọc.", "Khách theo tháng ở tiếp: Thao tác khác, Gia hạn hợp đồng. Nhập ngày trả mới, giá mới, tiền cọc mới, rồi in phụ lục ở mục Phụ lục gia hạn.", "Khách cần chuyển tiền cọc: Thao tác khác, Phiếu chuyển tiền cọc có mã QR."],
    notes: ["Khách tháng đi sớm: quyết toán tự tính lại tiền phòng theo số đêm ở thật và trừ phần đã thu dư.", "Khoản phát sinh của khách theo đêm cộng thẳng vào hóa đơn; của khách theo tháng chờ tới phiếu kế tiếp.", "Biên bản bàn giao giữ đúng danh sách lúc khách nhận phòng. Vừa sửa danh sách của phòng thì bấm Lấy lại danh sách.", "Kiểm tra tài sản quá 48 giờ trước khi trả phòng thì app nhắc kiểm tra lại.", "Ghi nhầm món hỏng thì bấm dấu × ở món đó. Khoản đã vào hóa đơn được trừ lại bằng một dòng mới.", "Chỉ hủy được khi khách chưa nhận phòng.", "Hoàn cọc và cấn trừ cọc làm ngay trong bước trả phòng.", "Nên đổi mã cửa mỗi lần khách đi. Ô Mã cửa mới có sẵn khi nhận và trả phòng.", "Hợp đồng và phụ lục là mẫu tham khảo, cần luật sư xem lại trước khi dùng. Trang in báo rõ còn thiếu thông tin gì.", "Giá mới chỉ tính từ tháng đã chọn, các tháng trước giữ giá cũ. Hủy được phụ lục mới nhất khi chưa lập phiếu theo giá mới.", "Khách trả phòng và trả đủ tiền thì tự nhận thư cảm ơn kèm link đánh giá, nếu có email và bạn đã dán link ở Cấu hình, tab Thông số hệ thống."],
  },
  housekeeping: {
    title: "Dọn phòng", intro: "Danh sách phòng chờ dọn và sổ đồ khách để quên, làm nhanh được trên điện thoại.",
    steps: ["Vào dọn phòng nào thì bấm Bắt đầu dọn ở phòng đó, để lễ tân biết.", "Dọn xong thì bấm Đã dọn xong.", "Thấy đồ khách để quên thì bấm Ghi đồ thất lạc, chọn phòng và ngày. App tự nối với khách ở gần nhất.", "Trả đồ cho khách rồi thì bấm Đã trả và ghi chú cách trả.", "Cần danh sách trên giấy thì bấm In."],
    notes: ["Phòng tự chuyển sang Chờ dọn khi khách trả phòng.", "Phòng có khách sắp đến hôm nay được xếp lên đầu.", "Phòng có việc khác, ví dụ cần kiểm tra lại, thì bấm Đổi tình trạng và ghi chú."],
  },
  rooms: {
    title: "Phòng và giá", intro: "Thông tin phòng, giá ngày thường, cuối tuần, theo tháng, và giá riêng cho lễ Tết.",
    steps: ["Bấm số phòng để mở trang chi tiết: ảnh, thông số, tiện ích, tình trạng.", "Bấm Sửa ở từng phòng để đổi giá hoặc loại phòng.", "Có lễ, hội chợ, sự kiện: bấm Thêm giá sự kiện, chọn các đêm, tăng hoặc giảm theo % hay số tiền. Xem giá mới của từng phòng rồi mới bấm Áp dụng.", "Muốn mọi phòng cùng một giá thì bấm Đặt giá cố định.", "Muốn bỏ giá lễ, mở lại Giá ngày lễ, chọn khoảng ngày và đánh dấu Bỏ giá riêng.", "Bấm Thêm phòng khi mở thêm phòng mới; tầng và vị trí quyết định chỗ của phòng trên sơ đồ."],
    notes: ["Đổi giá không làm thay đổi các đặt phòng đã lưu.", "Hai sự kiện không được trùng ngày trên cùng một phòng.", "Bỏ một sự kiện thì các đêm đó trở lại giá thường. Mức làm tròn giá nằm trong Cấu hình.", "Đêm cuối tuần mặc định là thứ Sáu và thứ Bảy, đổi được trong Cấu hình."],
  },
  room: {
    title: "Chi tiết phòng", intro: "Mọi thứ về một phòng: ảnh, giá, thông số, tiện ích, tình trạng, khách sắp tới và lịch sử sửa chữa.",
    steps: ["Mở phần Ảnh, chọn hoặc kéo ảnh vào. Xem trước, bỏ ảnh không ưng rồi bấm Tải lên.", "Kéo ảnh, hoặc bấm Lên, Xuống để xếp thứ tự. Ảnh đầu tiên là ảnh bìa. Xong thì bấm Lưu thứ tự, chú thích.", "Mở phần Tài sản để lập danh sách đồ đạc và giá đền: lấy danh sách gợi ý, bỏ món không có, rồi chép sang phòng khác.", "Mở phần Thông số, tiện ích, SEO để điền cho khách xem, rồi bấm Lưu nội dung phòng.", "Mục Dịch vụ của phòng: bấm vào một dịch vụ để sửa giá, bấm dịch vụ Chưa bật để điền giá và dùng.", "Có đồ hỏng thì bấm Báo hỏng ở mục Sửa chữa, bảo dưỡng. Làm xong bấm Hoàn thành và ghi chi phí.", "Bấm Đổi tình trạng khi phòng đang dọn, chờ kiểm tra hoặc có lỗi nhỏ.", "Bấm Trang khách xem để kiểm tra phòng hiện ra thế nào."],
    notes: ["Ảnh cần ít nhất 1024 × 683, nên chụp ngang, ban ngày, bật hết đèn.", "Mỗi phòng nên có 5 đến 10 ảnh: chỗ ngủ, phòng tắm, bếp, cửa sổ.", "Khách không thấy tình trạng, ghi chú nội bộ và lịch của phòng.", "Món khách làm hỏng hoặc mất hiện nhãn ở danh sách tài sản cho tới khi việc đó xong ở Bảo trì.", "Bỏ dấu ở Hiện phòng này trên trang giới thiệu thì khách không thấy phòng và ảnh nữa."],
  },
  guests: {
    title: "Khách lưu trú", intro: "Hồ sơ của mọi khách đã và đang ở: giấy tờ, ảnh, lịch sử lưu trú.",
    steps: ["Tìm theo tên. Có quyền xem giấy tờ thì tìm được cả theo số giấy tờ và số điện thoại.", "Bấm vào khách để xem hồ sơ, lịch sử ở và ảnh giấy tờ.", "Bấm Thêm khách rồi chọn ảnh căn cước hoặc hộ chiếu, app đọc và tự điền. Căn cước cần rõ mã QR, hộ chiếu cần rõ hai dòng mã ở cuối trang.", "Tải ảnh mặt trước và mặt sau giấy tờ trong hồ sơ khách."],
    notes: ["Số giấy tờ và ảnh được mã hóa. Người không có quyền chỉ thấy tên và quốc tịch.", "Ảnh giấy tờ được xóa khi quá thời hạn giữ trong Cấu hình.", "Không gửi ảnh giấy tờ của khách qua Zalo hay email."],
  },
  declarations: {
    title: "Khai báo lưu trú", intro: "Theo dõi từng khách đã khai báo với công an hay chưa, và xuất danh sách Excel.",
    steps: ["Khách nhận phòng xong sẽ tự vào danh sách Chưa khai báo.", "Cột Còn thiếu cho biết hồ sơ khách thiếu mục gì. Bấm tên khách để bổ sung.", "Chọn Khách nước ngoài hoặc Khách Việt Nam để làm từng nhóm, vì thời hạn khác nhau.", "Bấm Khai báo ở từng khách: bấm Mở cổng, rồi bấm Chép ở từng ô để dán sang.", "Gửi xong trên cổng thì quay lại bấm Đã khai báo và chép mã hồ sơ cổng vừa cấp. Chưa có mã thì để trống, sau này bấm Ghi mã ở phần Đã khai báo.", "Cần bản giấy: bấm Phiếu NA17, CT14 cho nhiều khách, hoặc Mở phiếu ở từng khách. Phiếu đúng mẫu của Bộ Công an, in hoặc tải Word.", "Khai nhiều khách một lần: bấm File cho cổng, chọn khách, tải file rồi đưa lên cổng. Cổng nhận xong thì bấm Đánh dấu để ghi cả nhóm là đã khai báo.", "Muốn danh sách để xem và lưu thì bấm Xuất Excel.", "Cần sổ khách theo khoảng ngày thì bấm Sổ khách lưu trú để tải Excel, hoặc In để in giấy."],
    notes: ["Khách nước ngoài: khai báo ngay khi khách tới.", "Khách Việt Nam: trước 23 giờ ngày khách tới; khách tới sau 23 giờ thì trước 8 giờ sáng hôm sau.", "File cho cổng làm theo mẫu xem ngày 27/12/2026. Cổng có thể đổi mẫu, nên lần đầu hãy thử với một khách và xem lại trên cổng trước khi gửi.", "Khách còn thiếu thông tin thì không vào file được, vì cổng sẽ từ chối cả danh sách. Bấm Mở hồ sơ để bổ sung.", "Mã hồ sơ do cổng của Bộ Công an cấp, app không tự tạo. Mã đặt phòng mới là mã riêng của app.", "Tên công an nhận phiếu và người khai điền một lần ở Cấu hình, Thông số hệ thống, nhóm Phiếu khai báo lưu trú.", "App chỉ nhắc và ghi nhận, không tự gửi thông tin cho cơ quan nào."],
    links: [{ label: "Cổng khai báo lưu trú, tạm trú của Bộ Công an", href: "https://tbltkbtt.bocongan.gov.vn" }, { label: "Thông tư 87/2026/TT-BCA về khai báo tạm trú của người nước ngoài", href: "https://congbao.chinhphu.vn/van-ban/thong-tu-so-87-2026-tt-bca-469804/66062.htm" }],
  },
  visitors: {
    title: "Người đến thăm", intro: "Sổ ghi người vào nhà thăm khách: ai, thăm phòng nào, vào và ra lúc mấy giờ.",
    steps: ["Bấm Ghi người đến thăm, chọn phòng đang có khách, nhập tên và số giấy tờ. Giờ vào là lúc bấm lưu.", "Người từng đến thì chọn ở ô Người từng đến, khỏi nhập lại và khỏi chụp lại ảnh.", "Khi họ về, bấm Đã về để ghi giờ ra.", "Cần xem hoặc thêm ảnh giấy tờ thì bấm Ảnh."],
    notes: ["Người ở lại qua đêm thì phải thêm vào danh sách khách của đặt phòng và khai báo lưu trú, không chỉ ghi ở đây.", "Khách trả phòng thì app tự ghi giờ ra cho người đến thăm còn lại của phòng đó.", "Số giấy tờ và ảnh được mã hóa. Ảnh tự xóa theo thời hạn giữ ảnh trong Cấu hình."],
  },
  history: {
    title: "Lịch sử khách", intro: "Phòng nào, ai đã ở, từ lúc nào tới lúc nào. Người đến thăm hiện bằng chữ nhỏ hơn.",
    steps: ["Chọn Đang ở để xem phòng nào đang có khách tên gì, số giấy tờ gì.", "Chọn phòng hoặc tháng để xem lại những ai đã ở.", "Tìm theo tên, mã đặt phòng, hoặc gõ đủ số giấy tờ.", "Bấm Xuất Excel để lấy file hai trang: khách ở và người đến thăm."],
    notes: ["Khách chuyển phòng giữa kỳ thì có mỗi phòng một dòng, đúng ngày giờ chuyển.", "Xem theo từng người thì mở Khách lưu trú."],
  },
  permits: {
    title: "Hạn tạm trú", intro: "Theo dõi ngày được ở lại Việt Nam của khách nước ngoài đang ở hoặc sắp đến.",
    steps: ["Chọn Cần nhắc để thấy khách tới lúc phải nhắc.", "Bấm Nhắc khách: lời nhắc tiếng Anh và tiếng Việt đã soạn sẵn. Bấm Chép rồi dán vào Zalo hoặc email.", "Gửi xong thì bấm Đã nhắc khách. App sẽ nhắc lại khi tới mốc kế tiếp.", "Khách gia hạn xong thì mở hồ sơ, sửa ngày Được tạm trú tới."],
    notes: ["Ngày hết hạn là ngày cuối cùng còn được ở lại.", "Ba mốc nhắc sửa được ở Cấu hình, Thông số hệ thống, nhóm Nhắc việc. Quá hạn thì app nhắc mỗi ngày.", "Khách trả phòng trước khi hết hạn thì không cần nhắc.", "Dòng chữ đỏ ở cột Trả phòng báo khách đặt ở lâu hơn hạn được ở lại."],
  },
  dataRequests: {
    title: "Yêu cầu dữ liệu", intro: "Sổ ghi khi khách muốn xem, sửa, ngừng dùng hoặc xóa dữ liệu cá nhân của họ.",
    steps: ["Bấm Ghi yêu cầu. Khách đã có hồ sơ thì mở hồ sơ rồi bấm Yêu cầu dữ liệu.", "Báo cho khách là đã nhận, rồi bấm Đã báo nhận. Hạn là 2 ngày làm việc.", "Làm theo yêu cầu: gửi thông tin, sửa hồ sơ hoặc xóa ảnh.", "Bấm Làm xong và ghi đã làm gì."],
    notes: ["Hạn làm xong: xem hoặc sửa 10 ngày, ngừng dùng 15 ngày, xóa 20 ngày, tính từ ngày nhận. Gia hạn được một lần, thêm đúng số ngày đó.", "App chỉ nhắc và ghi sổ, không tự sửa hay xóa dữ liệu của khách.", "Bấm In thông báo để có tờ hai thứ tiếng đặt ở quầy cho khách đọc."],
  },
  invoices: {
    title: "Hóa đơn", intro: "Mọi khoản phải thu của khách và số còn nợ.",
    steps: ["Lọc Chưa thu hoặc Quá hạn để biết cần nhắc ai.", "Bấm vào hóa đơn để xem chi tiết, thu tiền, in hoặc tải ảnh gửi khách.", "Khách chuyển khoản thì cho quét mã QR trên hóa đơn: đã có sẵn số tiền và nội dung."],
    notes: ["Khách trả nhiều lần được, hóa đơn tự cập nhật số còn lại.", "Đây là phiếu thu nội bộ, chưa phải hóa đơn điện tử gửi cơ quan thuế."],
  },
  invoice: {
    title: "Chi tiết hóa đơn", intro: "Xem, thu tiền, in và gửi hóa đơn cho khách.",
    steps: ["Bấm Thu tiền, nhập số tiền và cách trả.", "Tick Gửi hóa đơn qua email khi thu tiền thì khách nhận hóa đơn ngay sau đó. Khách xin hóa đơn lúc khác thì bấm Gửi email.", "Bấm Tải ảnh để gửi khách qua Zalo, hoặc In để in giấy hoặc lưu PDF.", "Khách cần giấy đã nhận tiền thì bấm Phiếu ở khoản thu đó.", "Ghi nhầm khoản thu thì bấm Hủy ở khoản đó và ghi lý do, rồi thu lại cho đúng.", "Hóa đơn sai tổng tiền thì bấm Sửa số tiền, nhập tổng đúng và lý do."],
    notes: ["Thư tự chọn tiếng theo khách: Việt, Anh, Hàn, Trung, Tây Ban Nha hoặc Nga. Bấm Gửi email thì đổi được.", "Email có các khoản, số tiền, mã QR nếu còn nợ và file PDF. Không có số giấy tờ hay số điện thoại của khách.", "Phiếu gửi đi không thay cho hóa đơn điện tử.", "Mã QR chỉ hiện khi đã điền tài khoản ngân hàng trong Cấu hình.", "Mã QR chỉ quét được bằng app ngân hàng Việt Nam. Khách nước ngoài thuê theo đêm sẽ thấy cách trả bằng tiếng Anh, sửa ở Cấu hình, Thông số hệ thống, nhóm Hóa đơn.", "Không sửa trực tiếp khoản đã thu, để sổ sách luôn đối chiếu được.", "Sửa số tiền chỉ thêm một dòng điều chỉnh, các dòng cũ vẫn giữ nguyên. Không giảm được thấp hơn số khách đã trả."],
  },
  monthly: {
    title: "Chốt tháng", intro: "Ghi số điện nước và lập phiếu tháng cho tất cả khách dài hạn trong một lần.",
    steps: ["Chọn tháng và hạn thanh toán.", "Nhập số điện, số nước mới của từng phòng. Số cũ đã hiện sẵn.", "Bấm hình máy ảnh cạnh ô số để lưu ảnh đồng hồ, dùng khi khách hỏi lại.", "Bấm Xem trước để kiểm tra từng phòng.", "Đúng rồi thì bấm Lập phiếu."],
    notes: ["Phải nhập đơn giá điện nước trong Cấu hình trước.", "Số mới nhỏ hơn số cũ sẽ bị chặn. Nếu đã thay đồng hồ, vào đặt phòng và chọn Thay đồng hồ.", "Có dòng nhắc mỗi ngày dùng gấp nhiều lần kỳ trước thì xem lại đồng hồ. Đúng số rồi vẫn lập phiếu được.", "Có khung đỏ báo giá cao hơn hóa đơn thì bấm Dùng giá ngay trong khung để hạ giá. Vẫn lập phiếu với giá cao thì app hỏi lại và ghi vào nhật ký.", "Phiếu gồm tiền phòng của tháng chọn, điện nước dùng từ lần chốt trước, phí hằng tháng và khoản phát sinh đang chờ."],
  },
  expenses: {
    title: "Chi phí", intro: "Sổ chi của tòa nhà, dùng để tính lợi nhuận.",
    steps: ["Bấm Ghi chi phí, chọn loại, ngày và số tiền.", "Chọn phòng nếu chi cho một phòng cụ thể.", "Lọc theo khoảng ngày và loại để xem tổng.", "Mỗi tháng mở Hóa đơn điện nước tòa nhà, bấm Nhập hóa đơn để ghi lượng dùng và tổng tiền trên hóa đơn điện, nước."],
    notes: ["Hoàn thành bảo trì có chi phí và nhập kho có giá nhập sẽ tự ghi vào đây, không cần ghi lại.", "Không được thu tiền điện của khách cao hơn hóa đơn điện lực. App so giá đang thu với giá bình quân trên hóa đơn mới nhất và báo đỏ khi cao hơn. Bấm Dùng giá để lấy đúng giá trên hóa đơn.", "Cột Đã tính cho khách so tiền điện trên các phiếu với hóa đơn của tháng đó và chỉ ra phần thu dư.", "Nhập hóa đơn có chọn Ghi luôn vào sổ chi thì xóa hóa đơn cũng xóa khoản chi đó."],
  },
  inventory: {
    title: "Kho", intro: "Đồ uống, đồ dùng để bán hoặc phục vụ khách.",
    steps: ["Bấm Thêm sản phẩm, đặt giá bán và mức tồn tối thiểu.", "Bấm Nhập, Xuất ở từng sản phẩm. Kiểm kho: nhập số đếm thực tế, app tự tính chênh lệch.", "Bán cho khách: chọn Bán cho khách và chọn phòng, tiền tự vào hóa đơn của phòng đó.", "Xem lại ngày nhập, số lượng, giá nhập, người làm: mở Lịch sử nhập xuất, chọn khoảng ngày. Bấm Lịch sử ở một sản phẩm để xem riêng món đó."],
    notes: ["Mỗi lần nhập, xuất được lưu lại và không sửa được. Ghi nhầm thì dùng Kiểm kho để chỉnh số tồn.", "Không xuất được nhiều hơn số đang có.", "Hàng dưới mức tối thiểu sẽ được nhắc ở Tổng quan."],
  },
  maintenance: {
    title: "Bảo trì", intro: "Theo dõi việc sửa chữa và bảo dưỡng định kỳ.",
    steps: ["Bấm Báo hỏng, chọn phòng và thiết bị. Hành lang, thang máy, máy bơm thì chọn Khu vực chung.", "Việc định kỳ như vệ sinh máy lạnh thì nhập số ngày lặp lại.", "Xong việc thì bấm Hoàn thành và ghi chi phí nếu có."],
    notes: ["Việc có nhãn Đang hỏng hoặc Đang thiếu là do kiểm tra tài sản lập ra. Hoàn thành thì món đó tự đủ lại cho khách sau.", "Việc định kỳ tự tạo lần kế tiếp khi hoàn thành.", "Báo hỏng không tự khóa phòng. Phòng không cho thuê được thì khóa ở Sơ đồ tòa nhà."],
  },
  reports: {
    title: "Báo cáo", intro: "Thu, chi, lợi nhuận và công suất phòng theo tháng, theo phòng và theo kênh.",
    steps: ["Chọn khoảng tháng.", "Đọc biểu đồ để thấy xu hướng, xem bảng bên dưới để lấy số chính xác.", "Bấm Xuất Excel để lưu hoặc gửi kế toán, bấm In để in giấy hoặc lưu PDF."],
    notes: ["Doanh thu là tiền thực thu, tính theo ngày thu tiền.", "Riêng mục Doanh thu tính thuế tính khi khách trả phòng hoặc theo phiếu từng tháng, dù đã thu tiền hay chưa. App nhắc khi tới 80% ngưỡng và khi vượt ngưỡng.", "Ngưỡng doanh thu năm sửa trong Thông số hệ thống. Hãy hỏi cơ quan thuế xem khách theo đêm và theo tháng có cộng gộp hay không.", "Công suất là số đêm có khách chia cho số đêm có thể bán, không tính đêm phòng đang khóa để bảo trì.", "Tháng đang chạy chỉ tính công suất tới hôm nay."],
  },
  taxForm: {
    title: "Tờ khai thuế", intro: "Lập Thông báo doanh thu, tờ khai thuế năm mẫu 01/TKN-CNKD cho hộ có doanh thu từ ngưỡng trở xuống. App không tự nộp.",
    steps: ["Lần đầu: điền Thông tin người nộp thuế ở cuối trang. Các mã lấy trong phần mềm HTKK.", "Chọn năm và kỳ khai. Nhà mở trong năm thì khai theo 6 tháng.", "Đọc các dòng nhắc, bấm vào từng dòng để lập phiếu tháng hoặc trả phòng còn thiếu.", "So từng ô doanh thu với sổ sách. Số nào khác thì gõ số đúng và ghi lý do.", "Có khách qua Airbnb, Booking.com, Agoda thì nhập số thuế kênh đã trừ.", "So hai bản ở đầu trang: Bản gộp chung cộng hai loại khách, Bản khai riêng tách khách theo đêm và khách theo tháng.", "Ở bản muốn nộp, bấm Xem và in để kiểm tra, hoặc Tải XML để nộp trên cổng thuế."],
    notes: ["Doanh thu tính khi khách trả phòng hoặc theo từng tháng thuê, dù đã thu tiền hay chưa. Tiền cọc không tính, trừ khi giữ lại.", "File XML chưa được cổng thuế xác nhận. Hãy mở thử bằng HTKK trước khi nộp.", "Vượt ngưỡng thì không dùng mẫu này nữa, phải khai theo quý mẫu 01/CNKD. App chỉ ra các quý phải khai nhưng chưa lập mẫu đó.", "Mỗi kỳ chỉ nộp một trong hai bản. Hỏi cơ quan thuế rồi chọn Bản dùng để nộp ở cuối trang.", "Bản khai riêng có tiền thuê theo tháng thì chưa tải được XML, phải nhập tay trên cổng thuế theo bản in."],
  },
  documents: {
    title: "Hồ sơ cho cơ quan", intro: "Lấy đúng file khi thuế, công an hoặc cơ quan thống kê hỏi, theo khoảng ngày họ yêu cầu.",
    steps: ["Chọn khoảng ngày, ví dụ Quý trước.", "Tìm nhóm cơ quan đang hỏi, đọc dòng giải thích dưới tên file.", "Bấm Tải Excel. Với sổ khách lưu trú có thể bấm In để in giấy."],
    notes: ["Lần đầu dùng: vào Cấu hình, mục Thông số hệ thống, điền tên hộ kinh doanh, mã số thuế và tỷ lệ thuế. App để tỷ lệ là 0 vì con số này phải hỏi cơ quan thuế.", "S1a-HKD và S2a-HKD chỉ dùng một: không phải nộp GTGT, TNCN thì S1a; nộp theo tỷ lệ doanh thu thì S2a. Hộ nộp TNCN trên thu nhập còn cần các sổ khác, hãy hỏi kế toán.", "Doanh thu trong sổ tính khi khách trả phòng hoặc theo phiếu từng tháng, dù đã thu tiền hay chưa, để khớp với tờ khai thuế. Vì vậy có thể khác màn Báo cáo.", "Khai báo lưu trú vẫn phải làm trên cổng của Bộ Công an. Muốn nhập nhiều khách bằng file thì dùng file mẫu tải trong tài khoản của cơ sở trên cổng."],
  },
  users: {
    title: "Tài khoản", intro: "Người được dùng hệ thống và ủy quyền tạm thời khi bạn đi vắng.",
    steps: ["Bấm Thêm tài khoản, chọn vai trò. Mật khẩu tạm hiện một lần, hãy chép lại đưa cho người dùng.", "Người nghỉ việc: bấm Sửa và tắt Đang hoạt động. Họ bị đăng xuất ngay.", "Đi vắng: bấm Ủy quyền, chọn vai trò và khoảng ngày. Hết ngày quyền tự thu lại.", "Bật đăng nhập hai bước cho tài khoản của bạn: bấm tên mình ở góc dưới bên trái, chọn Đăng nhập hai bước, quét mã bằng app xác thực trên điện thoại. Nên bật trước khi đưa app lên mạng."],
    notes: ["Mỗi người một tài khoản, đừng dùng chung, để nhật ký biết ai đã làm gì.", "Bạn không cấp được quyền mà chính bạn không có.", "Mất điện thoại: dùng một mã dự phòng, hoặc nhờ quản lý khác bấm Đặt lại mật khẩu. Đặt lại thì đăng nhập hai bước cũng tắt."],
  },
  roles: {
    title: "Vai trò và quyền", intro: "Mỗi vai trò là một nhóm quyền. Đổi quyền của vai trò là đổi cho mọi người đang giữ vai trò đó.",
    steps: ["Bấm vào vai trò để xem và sửa quyền.", "Bấm Thêm vai trò để tạo nhóm riêng, ví dụ Lễ tân hoặc Kế toán.", "Đánh dấu các quyền cần thiết rồi lưu. Thay đổi có hiệu lực ngay."],
    notes: ["Vai trò Quản lý luôn có mọi quyền và không sửa được.", "Chỉ cấp vừa đủ quyền cho công việc."],
  },
  settings: {
    title: "Cấu hình", intro: "Thông tin tòa nhà, tài khoản nhận tiền, đơn giá và cách tính.",
    steps: ["Điền tên, địa chỉ, số điện thoại: các mục này hiện ở trang giới thiệu và trên hóa đơn. Lời giới thiệu sửa ở Trang giới thiệu.", "Chọn ngân hàng và nhập số tài khoản để hóa đơn có mã QR. Kiểm tra kỹ rồi quét thử một lần.", "Nhập đơn giá điện và nước trước khi chốt tháng đầu tiên. Giá điện không được làm tổng tiền thu của khách vượt hóa đơn điện lực.", "Điền địa chỉ nhận thư báo khi có khách hỏi phòng, bấm Gửi thư thử để kiểm tra."],
    notes: ["Đổi tài khoản nhận tiền được ghi rõ trong nhật ký.", "Đổi đơn giá không ảnh hưởng hóa đơn đã lập."],
  },
  catalog: {
    title: "Danh mục", intro: "Các danh sách dùng trong app: tình trạng phòng, tiện ích, thông số, kênh đặt, kênh liên lạc, loại chi, tài sản gợi ý. Sửa ở đây thì mọi màn hình đổi theo.",
    steps: ["Chọn danh sách bên trái (trên điện thoại chọn ở ô trên cùng).", "Bấm Thêm mục để thêm, Sửa để đổi tên, màu hoặc hình.", "Bấm mũi tên để đổi thứ tự hiện ra.", "Không dùng nữa thì bấm Tắt: không chọn mới được, dữ liệu cũ vẫn hiện đúng tên."],
    notes: ["Khách đến từ: mỗi kênh có ký tự đầu riêng cho mã đặt phòng, như AG là Agoda. Đổi ở đây chỉ áp dụng cho đặt phòng mới, mã cũ giữ nguyên.", "Mục có nhãn App cần thì sửa được nhưng không tắt hay xóa được.", "Mục đang được dùng thì không xóa được, hãy tắt.", "Link Booking.com, Airbnb, Facebook, Zalo gắn ở hai danh sách cuối."],
  },
  contractSettings: {
    title: "Hợp đồng và phiếu", intro: "Thông tin và câu chữ in sẵn trên hợp đồng, phụ lục và phiếu xác nhận đặt phòng.",
    steps: ["Điền tên, CCCD và địa chỉ của chủ nhà. Hợp đồng và phụ lục tự lấy từ đây.", "Có thỏa thuận riêng thì ghi mỗi dòng một ý, tiếng Việt và tiếng Anh theo cùng thứ tự.", "Tải logo và ảnh bìa. Logo hiện trên mọi phiếu, ảnh bìa hiện trên phiếu xác nhận và thư gửi khách.", "Sửa lời chào, lời kết và chính sách hủy của phiếu xác nhận. Để trống thì dùng câu có sẵn."],
    notes: ["Số CCCD của chủ nhà được mã hóa và chỉ người có quyền xem số giấy tờ mới thấy.", "Số ngày báo trước, ngày hoàn cọc và ngày trả tiền hằng tháng sửa ở Thông số hệ thống, nhóm Hợp đồng."],
  },
  config: {
    title: "Thông số hệ thống", intro: "Các giá trị lưu trong cơ sở dữ liệu mà app dùng để tính: thuế, số ngày nhắc việc, thời hạn giữ dữ liệu.",
    steps: ["Đọc phần Ảnh hưởng của thông số định sửa.", "Bấm Mở khóa để sửa, đổi giá trị rồi bấm Xem lại và lưu.", "So giá trị cũ và mới trong hộp hỏi lại, đánh dấu đã kiểm tra rồi xác nhận."],
    notes: ["Không chắc thì đừng đổi. Mỗi thông số đều ghi giá trị ban đầu để quay lại được.", "Thuế suất và cách ghi thuế: hỏi cơ quan thuế hoặc kế toán trước khi điền.", "Mọi lần đổi đều ghi vào Nhật ký kèm người sửa, giá trị cũ và giá trị mới.", "Mật khẩu và khóa bí mật không nằm ở đây."],
  },
  faqs: {
    title: "Câu hỏi hay gặp", intro: "Các câu hỏi và trả lời hiện ở trang Câu hỏi thường gặp. Năm câu đầu cũng hiện ở trang đầu.",
    steps: ["Bấm Thêm câu hỏi. Viết đúng câu khách hay hỏi, trả lời ngắn và thẳng.", "Điền thêm tiếng Anh cho khách nước ngoài. Tiếng Hàn, Trung, Tây Ban Nha, Nga sửa ở Bản dịch.", "Bấm mũi tên để đưa câu quan trọng lên đầu.", "Tạm không dùng thì bấm Ẩn, không cần xóa."],
    notes: ["Đổi giá, giờ nhận phòng hay nội quy thì nhớ xem lại câu trả lời có nhắc tới chúng.", "Các câu có sẵn được viết từ điều kiện thuê và nội quy của bạn. Hãy đọc lại một lượt.", "Đang tìm hoặc lọc thì không đổi thứ tự được.", "Google đọc được các câu này, nên viết giống câu khách gõ khi tìm."],
  },
  blog: {
    title: "Blog", intro: "Bài viết cho khách đọc, như cách đi từ sân bay hay quán ăn gần tòa nhà.",
    steps: ["Bấm Viết bài và đặt tên. Bài mới là bản nháp, khách chưa thấy.", "Viết nội dung ở ô bên trái, xem khách sẽ thấy gì ở bên phải. Ô viết hiện đúng như bài thật. Các nút phía trên dùng để làm tiêu đề, chữ đậm, danh sách, link.", "Có bài sẵn trong Word, Google Docs hay trang của bạn thì chép rồi dán vào ô viết. Tiêu đề, chữ đậm, danh sách, link được giữ; chỗ có ảnh thành ô trống, bấm Chọn ảnh ở ô đó.", "Chèn ảnh: bấm Chèn ảnh, dán ảnh vừa sao chép, hoặc kéo ảnh thả vào ô viết. Chú thích viết ngay dưới ảnh.", "Bấm ngôi sao ở mục Ảnh trong bài để chọn ảnh bìa. Không chọn thì app lấy ảnh đầu tiên trong bài.", "Chuyển sang Tiếng Anh để viết bản tiếng Anh.", "Bấm Lưu bài khi viết dở. Xong thì bấm Đăng bài."],
    notes: ["Chưa có bài nào được đăng thì mục Blog không hiện trên trang giới thiệu.", "Bấm Gỡ bài để tạm ẩn. Xóa bài là mất luôn ảnh trong bài.", "Bài đã đăng thì đừng đổi địa chỉ bài, link đã gửi cho khách sẽ hỏng.", "Đừng viết tên khách, số giấy tờ hay phòng nào đang trống vào bài.", "Chỉ đăng bài và ảnh của bạn hoặc được phép đăng lại. Bài chép nguyên từ trang khác cũng khó lên Google.", "Ảnh trong bài cần ít nhất 600 × 300. Ảnh bìa nên từ 1200 × 800.", "Trang giới thiệu hiện 3 bài mới nhất kèm ảnh."],
  },
  translations: {
    title: "Bản dịch", intro: "Câu chữ trên trang giới thiệu cho khách Hàn Quốc, Trung Quốc, Tây Ban Nha và Nga.",
    steps: ["Chọn thứ tiếng.", "Bấm Cần dịch để chỉ xem câu chưa dịch hoặc câu gốc đã đổi.", "Sửa ở ô bên phải rồi bấm Lưu bản dịch."],
    notes: ["Câu chưa dịch thì khách thấy tiếng Anh, thiếu tiếng Anh thì thấy tiếng Việt.", "Bản dịch có sẵn do máy soạn. Nên nhờ người bản xứ đọc lại, nhất là điều khoản và nội quy.", "Muốn tắt một thứ tiếng: vào Danh mục, mục Ngôn ngữ trang giới thiệu."],
  },
  site: {
    title: "Trang giới thiệu", intro: "Nội dung khách thấy khi mở trang web, và cách trang hiện trên Google.",
    steps: ["Viết câu mở đầu và lời giới thiệu bằng hai thứ tiếng.", "Chọn ảnh bìa từ ảnh các phòng.", "Viết trang Về chúng tôi: ai quản lý, cho thuê thế nào.", "Thêm địa điểm gần đây: đây là những chữ khách hay gõ khi tìm phòng.", "Ảnh trên trang: mỗi vị trí tải được tối đa 5 ảnh thật, khách bấm hoặc rê chuột để xem lần lượt.", "Xem ô xem trước trên Google, chỉnh tiêu đề và mô tả cho vừa.", "Bấm Lưu trang giới thiệu, rồi bấm Mở trang giới thiệu để kiểm tra."],
    notes: ["Có tên miền thì điền Địa chỉ trang web, để Google dùng đúng địa chỉ.", "Đăng ký ở Google Search Console, chép mã xác minh vào đây, lưu lại rồi bấm xác minh bên Google.", "Ảnh và mô tả từng phòng sửa ở Phòng và giá.", "Địa chỉ, điện thoại, Zalo và email ở chân trang lấy từ Cấu hình. Chưa điền thì không hiện.", "Google cần vài ngày tới vài tuần mới hiện thay đổi."],
    links: [{ label: "Google Search Console", href: "https://search.google.com/search-console" }],
  },
  backups: {
    title: "Sao lưu", intro: "App tự sao lưu sau mỗi đợt thay đổi và ít nhất mỗi ngày một bản. Mọi bản đều được mã hóa.",
    steps: ["Bấm Sao lưu ngay trước khi làm việc lớn.", "Thỉnh thoảng bấm Kiểm tra ở một bản để chắc chắn mở được.", "Cần quay lại dữ liệu cũ thì bấm Khôi phục, nhập mật khẩu và gõ KHOI PHUC.", "Muốn xem bản sao lưu bằng Excel thì chạy mo-sao-luu.sh ở thư mục cài app, cách làm nằm trong documents/BACKUP_GUIDE.md."],
    notes: ["Khôi phục sẽ thay toàn bộ dữ liệu hiện tại. App tự sao lưu dữ liệu hiện tại trước khi thay.", "Sau khi khôi phục, mọi người phải đăng nhập lại bằng mật khẩu của thời điểm đó.", "Bản sao lưu chỉ mở được bằng encryption_key trong file cấu hình. Hãy cất khóa này ở nơi khác máy chủ.", "Đặt remote_dir trong file cấu hình để có thêm một bản ở nơi khác, ví dụ thư mục Google Drive."],
  },
  audit: {
    title: "Nhật ký", intro: "Ai đã làm gì, lúc nào. Không ai sửa hay xóa được nhật ký từ trong app.",
    steps: ["Gõ tên người, mã đặt phòng hoặc nội dung để tìm.", "Bấm Xem thêm để lùi về trước."],
    notes: ["Thao tác nhờ ủy quyền tạm thời có nhãn Ủy quyền.", "Nhật ký không chứa số giấy tờ, số điện thoại, mật khẩu hay mã cửa."],
  },
  guide: { title: "Hướng dẫn", intro: "Mọi hướng dẫn của từng màn hình, gom vào một chỗ.", steps: ["Bấm vào một mục để đọc.", "Ở màn hình nào cũng có nút Hướng dẫn ở góc trên bên phải.", "Bấm Tải lại để lấy số liệu mới nhất. Trang đang xem, ô tìm và bộ lọc vẫn giữ nguyên."] },
});
export type GuideKey = keyof typeof guides;
