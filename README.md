# Trạm ôn tập — nhiều môn học

Không gian ôn trắc nghiệm nhiều môn bằng tiếng Việt. Có sẵn môn Kiểm thử phần mềm với 168 câu và 12 đề để tiếp tục ôn tập.

## Chạy trên máy

1. Máy cần Node.js 20 trở lên. Không cần cài thư viện phụ thuộc.
2. Mở `start-local.cmd`, hoặc chạy `npm start` trong thư mục dự án.
3. Mở **http://127.0.0.1:4173** và giữ cửa sổ máy chủ mở khi dùng.

Xem [hướng dẫn bản local](LOCAL-SERVER.md) để đổi cổng, sao lưu và tìm vị trí tệp.

## Phần quản lý mới

- **Môn học & chương:** thêm, sửa, xóa môn; chia chương, mô tả và đặt ngày kiểm tra.
- **Ngân hàng câu hỏi:** quản lý nội dung, bốn lựa chọn, đáp án đúng, giải thích, nguồn và mức độ; tìm kiếm, lọc chương và phân trang.
- **Quản lý đề:** đặt tên, thời gian 1–180 phút và số câu từng chương. Kiểm tra đủ câu trước khi lưu.
- **Tệp tài liệu:** tải lên, liệt kê, tải xuống và xóa theo môn trên máy chủ local. Hỗ trợ PDF, Office, TXT, CSV, JSON, ảnh và ZIP; tối đa 25 MB mỗi tệp.
- **Sao lưu:** xuất/nhập JSON chứa môn, chương, câu hỏi và đề; có thêm bản sao tiến độ riêng gồm lịch sử, mục tiêu và dấu nhớ của tất cả môn. Kiểm tra dữ liệu và xác nhận trước khi thay thế.
- **Lịch sử:** bài đã làm giữ nguyên nội dung và đáp án dù ngân hàng được sửa hoặc xóa. Giữ 50 lượt gần nhất trong trình duyệt, gồm các môn.

Không có phần tài khoản theo yêu cầu. Máy chủ chỉ nhận kết nối từ chính máy này. Hai cửa sổ lưu cùng lúc sẽ được kiểm tra phiên bản để tránh ghi đè thay đổi mới hơn.

Bản local lưu môn/câu hỏi/đề ở `data/library.json`; tệp ở `data/uploads`, danh sách tệp ở `data/files.json`. Thư mục `data/` được bỏ qua khi đưa mã lên GitHub. Muốn sao lưu đầy đủ thư viện và tệp, dừng máy chủ rồi sao chép toàn bộ thư mục `data/`.

JSON thư viện không chứa tệp đính kèm hay lịch sử trình duyệt. Để chuyển cả kết quả học tập, tải thêm **bản sao tiến độ JSON** trong **Sao lưu & khôi phục → Tiến độ học tập**. Bản website tĩnh lưu thư viện trong trình duyệt; phần tải tệp lên ổ đĩa cần bản chạy bằng `start-local.cmd`.

## Môn Kiểm thử có sẵn

- 168 câu tự biên soạn, có lời giải và nguồn tham chiếu.
- 12 đề cố định; 6 đề đầu của dữ liệu gốc bao phủ 168 câu. Sau khi chỉnh ngân hàng, độ phủ được tính lại từ nội dung hiện có.
- Mỗi đề 30 câu, mỗi bài đúng 6 câu, thời gian 45 phút. Hết giờ tự nộp; thời gian vẫn chạy khi rời trang.
- Đề ngẫu nhiên ưu tiên câu khác lượt thi thử gần nhất, đảo lựa chọn.
- Luyện riêng từng bài: 12 câu, không giới hạn giờ, giải thích sau lần trả lời đầu.
- Tự lưu bài đang làm và lịch sử trên trình duyệt hiện tại.

## Sử dụng trên máy

Mở `dist/index.html` bằng Chrome hoặc Edge. Toàn bộ logic và câu hỏi nằm trong thư mục `dist`; không cần cài thêm thư viện. Phông chữ trực tuyến là tùy chọn, mất mạng sẽ dùng phông hệ thống.

Trong bản ZIP mới, giải nén toàn bộ rồi mở `start-local.cmd` để dùng đầy đủ phần quản lý tệp.

Tiến độ không tự đồng bộ giữa thiết bị hoặc giữa bản ngoại tuyến và bản trực tuyến; có thể chuyển thủ công bằng bản sao tiến độ JSON. Xóa dữ liệu trình duyệt sẽ xóa lịch sử chưa được sao lưu. Bộ đề phủ các chủ đề chính; không bảo đảm mọi chi tiết của tài liệu và không phải đề thi chính thức.

**Sao lưu tiến độ học tập v2:** lưu tiến độ bền vững từng nội dung câu hỏi, tối đa 50 lượt đã nộp cùng bản chụp câu hỏi/đáp án, mục tiêu hằng ngày và sổ câu cần nhớ của tất cả môn. Bản sao không chứa bài đang làm dở, cài đặt phiên Hôm nay, thư viện hay tệp tài liệu. Lịch sử khôi phục vẫn xem và chấm theo nội dung lúc làm bài, kể cả khi môn hoặc câu hỏi đã bị xóa; chọn **Xem tất cả các môn** trong Lịch sử để xem môn chưa có trong thư viện đích. Dấu nhớ cần thư viện có đúng mã môn/câu hỏi để hiện nội dung.

Chọn tệp tiến độ JSON tối đa 20 MB rồi **Kiểm tra & khôi phục**. Sau khi xác nhận, tiến độ bền vững, lịch sử đã nộp, mục tiêu và dấu nhớ hiện tại được thay thế; bài đang làm dở (kể cả lượt Hôm nay), cài đặt và thư viện trên trình duyệt đích được giữ lại. Bản sao v1 vẫn nhập được: lịch ôn được dựng lại chỉ từ lịch sử trong tệp, không thể phục hồi các lượt đã bị loại trước đó. Hộp xác nhận nêu rõ giới hạn này. Hãy xuất bản sao hiện tại trước khi thay thế nếu cần giữ cả hai bộ dữ liệu. Tệp sai định dạng bị từ chối trước khi ghi; lỗi ghi bộ nhớ sẽ hoàn tác các khóa đã ghi và báo lỗi. Tính năng dùng được cả khi mở `dist/index.html` và chạy máy chủ local; tiến độ vẫn thuộc bộ nhớ trình duyệt.

## Gợi ý ôn tập

**Hôm nay** là nút học chính trên trang chủ và có trang riêng trong điều hướng. Chọn **5, 15 hoặc 30 phút** và tỷ lệ **câu chưa gặp 0–100%**; cài đặt lưu riêng theo môn. Số câu được ghi rõ là **ước tính khoảng 1 câu/phút**, không phải đồng hồ đếm ngược và không tự nộp. Phiên lấy câu sai/bỏ trống đến hạn trước, rồi câu đến hạn khác và phần câu chưa gặp đã chọn, xen kẽ các chương trong từng nhóm. Nhóm thiếu câu sẽ lấy thêm từ nhóm còn lại, kể cả tỷ lệ 0%/100%; câu chưa đến hạn chưa được đưa vào.

Trong lượt Hôm nay, có thể đổi đáp án, đánh dấu và chuyển câu trước khi **Hoàn thành**. **Tạm dừng / Tiếp tục học** giữ nguyên câu hỏi, đáp án, vị trí, dấu đánh dấu và thời gian qua tải lại trang. Thời gian vẫn chạy khi rời trang cho đến khi tạm dừng. Chỉ Hoàn thành sau xác nhận mới ghi lịch sử và cập nhật lịch ôn; đáp án, giải thích, số câu đúng/sai/bỏ trống và ngày ôn tiếp theo hiện trong tổng kết. Bắt đầu lượt mới khi còn bài dở cần xác nhận thay thế, giống thi thử/luyện tập. Nếu hết câu đến hạn và câu chưa gặp, trang giải thích và chỉ ngày quay lại.

**Mục tiêu hôm nay** trên trang chủ cho phép đặt số câu và số phút theo từng môn. Tiến độ tính từ bài đã nộp trong ngày theo giờ trình duyệt; thời gian làm bài bao gồm lúc rời trang. Mục tiêu lưu trong trình duyệt hiện tại.

**Kế hoạch trước ngày thi** dùng ngày kiểm tra của môn, tiến độ bền vững và lịch ôn để đếm câu đến hạn trước ngày thi cùng câu chưa từng gặp, sau đó chia thành nhịp ôn trung bình mỗi ngày. Trang chủ có lối tắt đến kế hoạch; trang riêng phân rã số liệu theo chương và liên kết đến Hôm nay, Lịch ôn tập và Tiến độ. Ước lượng tính mỗi câu một lần, chưa dự đoán các lần ôn lặp có thể phát sinh sau đó; nếu chưa đặt ngày kiểm tra, trang hướng dẫn cập nhật trong Môn học & chương.

Trong **Sổ câu cần nhớ**, bạn có thể xuất JSON và nhập lại để gộp dấu nhớ. Tệp chỉ chứa mã môn/câu hỏi, cần thư viện tương ứng để hiển thị nội dung; nhập sai định dạng không thay thế dữ liệu hiện có.

**Tra cứu câu hỏi** hỗ trợ tìm có hoặc không dấu theo nội dung, lựa chọn, giải thích và nguồn; lọc chương và phân trang 25 câu. Đáp án được thu gọn để bạn tự suy nghĩ trước khi xem.

Trong **Tra cứu câu hỏi**, kết hợp **Trạng thái học** với từ khóa, chương và **Chỉ câu đã lưu** để tìm đúng nhóm cần học. Các nhóm gồm chưa gặp (chưa có lượt ôn hoàn thành), chưa trả lời (chưa từng chọn đáp án), cần củng cố (sai/bỏ trống lần gần nhất), đúng lần gần nhất, đến hạn và chưa đến hạn. Một câu có thể thuộc nhiều nhóm; số cạnh mỗi trạng thái được tính theo từ khóa, chương và dấu lưu đã áp dụng, trước khi lọc trạng thái. Nhấn **Tìm câu hỏi** để áp dụng hoặc cập nhật theo thời điểm hiện tại; **Xóa bộ lọc** trả về toàn bộ câu của môn. Bộ lọc tra cứu giữ khi chuyển trang trong phiên, đặt lại khi đổi môn hoặc tải lại. Riêng lượt luyện từ kết quả lưu một bản bộ lọc trong bài để tiếp tục đúng nhóm.

**Luyện từ kết quả đã lọc** tạo lượt luyện theo chương, tối đa 12 câu từ toàn bộ kết quả (không chỉ trang đang xem), không giới hạn thời gian và giải thích sau khi trả lời. Nút ghi rõ số câu sẽ luyện/tổng câu phù hợp của chương. Nhấn **Tìm câu hỏi** để áp dụng thay đổi bộ lọc trước khi chọn luyện. Nếu còn bài dở, phải xác nhận thay thế; hủy hoặc lỗi ghi bộ nhớ sẽ giữ bài cũ. Chọn đáp án, đánh dấu, rời trang và tải lại giữ nguyên bài; chỉ nộp bài mới cập nhật tiến độ và lịch ôn.

Sau khi nộp, **Luyện tiếp nhóm đã lọc** dùng bộ lọc của chính lượt đó và cùng chương, kể cả mở lại từ lịch sử, tải lại hoặc chuyển bản sao tiến độ. Danh sách được tính lại theo nội dung, trạng thái học, dấu lưu và thời điểm hiện tại; ưu tiên câu khác lượt trước nếu đủ câu. Vì vậy câu vừa trả lời đúng có thể rời nhóm cần củng cố/đến hạn, còn câu đã bỏ lưu sẽ rời nhóm chỉ câu đã lưu. Hết câu sẽ trở về tra cứu, không lấy rộng sang nhóm hoặc chương khác. **Về nhóm câu đã lọc** khôi phục bộ lọc của lượt và không xóa bài dở.

Tra cứu và mở lời giải không được tính là hoàn thành bài hay cập nhật lịch ôn. Phân loại theo đúng nội dung hiện có và tiến độ bền vững, độc lập với 50 lượt lịch sử. Bỏ lưu khi đang lọc sẽ cập nhật số lượng/phân trang, giữ phần giải thích đang mở và nội dung bộ lọc chưa gửi. Nếu tiến độ bị lỗi, trạng thái học tạm khóa và vẫn có thể tìm nội dung/lọc dấu lưu; dữ liệu lỗi được giữ nguyên để khôi phục.

**Sổ câu cần nhớ** lưu câu hỏi theo từng môn từ trang tra cứu hoặc khi làm bài. Dấu nhớ tồn tại sau khi tải lại trang trong cùng trình duyệt, hiển thị nội dung mới nhất và tự ẩn câu đã xóa. Dấu nhớ độc lập với đánh dấu tạm trong từng bài thi và chưa nằm trong JSON sao lưu thư viện.

Trong **Sổ câu cần nhớ**, phần **Luyện những câu đã lưu** bắt đầu một lượt luyện theo chương, tối đa 12 câu đã lưu hiện còn trong ngân hàng. Không giới hạn thời gian và có lời giải sau lần trả lời đầu. Bạn có thể thêm/bỏ dấu nhớ trong lúc luyện; bài đang làm vẫn giữ câu hỏi đã chọn, còn **Luyện một lượt khác** sẽ lấy danh sách đã lưu mới nhất.

Phiên bản hiện tại: **v0.2.2**. Trang **Tiến độ ôn tập** cho biết độ phủ câu hỏi, tỷ lệ đúng ở lần làm gần nhất và chương cần củng cố theo môn đang chọn. Độ phủ và kết quả gần nhất dùng tiến độ bền vững theo nội dung hiện tại, không mất khi lượt cũ bị loại khỏi lịch sử. Số lượt hoàn thành, điểm cao nhất và mục tiêu hằng ngày vẫn chỉ dựa trên tối đa 50 lượt lịch sử còn lưu; giao diện ghi rõ phạm vi này.

Trang **Bộ công cụ 20 chức năng** bổ sung một không gian thao tác riêng trong điều hướng: câu hỏi ngẫu nhiên, câu yếu, câu đến hạn, câu chưa trả lời, chuỗi ngày học, mục tiêu tuần, hẹn giờ tập trung, Pomodoro, ghi chú nhanh, đếm ngược kỳ thi, phân bố độ khó, chủ đề nổi bật, độ chính xác gần đây, xu hướng điểm, lịch học 7 ngày, sao lưu/khôi phục bộ công cụ, giao diện nền tối/gọn và hướng dẫn phím tắt. Các thiết lập, ghi chú và hẹn giờ được lưu bền vững trong trình duyệt hiện tại.

**Luyện câu chưa trả lời** trong trang luyện theo chương và Tiến độ chọn những nội dung chưa từng được chọn đáp án theo tiến độ bền vững, tối đa 12 câu mỗi lượt trong chương. Câu chỉ từng bỏ trống vẫn được đề xuất. Nếu đã từng chọn đáp án rồi bỏ trống ở lượt sau, câu vẫn tính vào độ phủ đã trả lời và thuộc nhóm cần ôn lại, không quay về nhóm chưa trả lời. Khác với nhóm này, **chưa gặp** trong Hôm nay/lịch ôn nghĩa là chưa từng có lượt ôn hoàn thành.

Trang chủ có mục **Hôm nay ôn gì?** gợi ý tối đa ba chương của môn đang chọn: ưu tiên chương còn câu sai hoặc bỏ trống, sau đó đến chương ít luyện. Có thể bắt đầu luyện ngay từ gợi ý.

**Lịch ôn tập** trên thanh điều hướng và trang chủ cho biết số câu đến hạn, chưa đến hạn và chưa gặp của môn đang chọn. Sau các lần trả lời đúng liên tiếp ở những ngày khác nhau, câu hỏi được hẹn ôn sau **1, 3, 7, 14 rồi 30 ngày**, tính từ đầu ngày theo giờ trên thiết bị. Một câu chỉ tăng tối đa một mức mỗi ngày; trả lời sai hoặc bỏ trống bắt đầu lại nhịp ôn và cần ôn ngay. Câu chưa gặp sẽ có lịch sau lần làm đầu tiên.

Chọn **Ôn … câu đến hạn** theo chương để luyện tối đa 12 câu: ưu tiên câu sai/bỏ trống, rồi câu có ngày đến hạn cũ nhất. Bài chưa nộp chưa làm thay đổi lịch. Sau khi nộp, câu trả lời đúng được hẹn sang ngày tiếp theo phù hợp; **Luyện một lượt khác** lấy phần còn đến hạn trong chương, hoặc trở về lịch nếu đã hết. Lịch tự cập nhật khi mở lại trang và khi sang ngày mới.

**Dự báo ôn tập 7 ngày** nằm trong Lịch ôn tập, gồm hôm nay và sáu ngày tiếp theo theo lịch địa phương trên thiết bị. Mỗi câu đã có lịch xuất hiện đúng một lần: câu quá hạn gộp vào hôm nay; câu hẹn muộn hơn hôm nay được nêu riêng với câu đến hạn ngay. Các ngày sau dùng ranh giới đầu ngày đến trước đầu ngày kế tiếp, kể cả nơi đổi giờ DST. Câu hẹn sau khoảng này được đếm riêng; câu chưa gặp chưa có lịch. Đây là ảnh chụp lịch hiện tại, không phải lịch sử đã học, kế hoạch cố định hay dự đoán các lần ôn lặp tương lai. Hoàn thành bài, khôi phục tiến độ hoặc thay đổi nội dung ngân hàng sẽ cập nhật dự báo.

Lịch ôn và Hôm nay dùng tiến độ bền vững từng câu, độc lập với giới hạn 50 lượt lịch sử. Lần mở đầu sau nâng cấp chỉ chuyển những lượt hợp lệ còn có trong bộ nhớ; không suy đoán các lượt đã mất và không cộng lại khi tải trang. Định danh nội dung gồm môn, mã câu, nội dung, lựa chọn theo thứ tự và đáp án: sửa các phần này bắt đầu lịch riêng; sửa lời giải/nguồn/chương không làm mất lịch cũ. Nội dung cũ vẫn được giữ trong tiến độ và lịch sử vẫn chấm bằng bản chụp gốc. Dữ liệu bền vững và bài hoàn thành lưu cùng một lần ghi; lỗi ghi giữ bài dở để thử lại. Dữ liệu lỗi/phiên bản không hỗ trợ được giữ nguyên, hiện cảnh báo và chặn ghi đè cho đến khi khôi phục bản sao hợp lệ. Chi tiết schema, quy tắc chuyển đổi và API: [LEARNING-STATE.md](LEARNING-STATE.md).

Trong **Luyện theo bài**, mục **Ôn câu sai & bỏ trống** tạo lượt luyện tối đa 12 câu mỗi chương, không giới hạn giờ và có giải thích sau khi trả lời. Gợi ý và nút luyện lại dùng lần làm gần nhất trong tiến độ bền vững từng câu, độc lập với giới hạn 50 lượt lịch sử. Trả lời đúng ở lượt mới sẽ loại câu khỏi danh sách; câu đã đổi nội dung, lựa chọn hoặc đáp án không kế thừa lỗi cũ. Dữ liệu ôn tập thuộc trình duyệt hiện tại.

## Kiểm tra

`npm test` chạy kiểm tra ngân hàng gốc, mô hình nhiều môn, chuyển dữ liệu cũ, tiến độ bền vững, Hôm nay, lịch ôn, kế hoạch trước ngày thi, luyện câu đã lưu, sao lưu v1/v2 và API local thật. Kiểm tra trình duyệt bổ sung bằng `node browser-check.cjs`, `node browser-management-check.cjs`, `node progress-backup-browser-check.cjs`, `node review-schedule-browser-check.cjs`, `node milestone-browser-check.cjs`, `node durable-views-browser-check.cjs`, `node explorer-learning-browser-check.cjs` và `node explorer-practice-browser-check.cjs` trong môi trường có Playwright/Chrome. Công cụ kiểm tra tiến độ, lịch ôn và milestone chạy cả bản mở tệp trực tiếp và máy chủ local với dữ liệu thử riêng; hỗ trợ `CHROME_PATH` và `PLAYWRIGHT_MODULE` để chỉ định môi trường. Bản ứng dụng không phụ thuộc các công cụ này. Kiểm tra milestone dùng thư mục tạm riêng và ghi ảnh 320/1440px, không dùng `data/` của người học.

Các kiểm tra gồm phân bổ câu theo chương, thời lượng tùy chỉnh, lịch sử không đổi sau khi sửa đáp án, nhập/xuất JSON, dữ liệu nhập sai, chống ghi đè giữa hai cửa sổ, tải/xóa tệp, bảo toàn dữ liệu lỗi và bố cục 320–1440px.
