# Trạm ôn tập — nhiều môn học

Không gian tự học nhiều môn bằng tiếng Việt: người dùng tự tạo môn, chương, bài lý thuyết, ngân hàng câu hỏi và lời giải, rồi chọn cách ôn phù hợp. Môn Kiểm thử phần mềm có sẵn là nội dung mẫu để thử các luồng học; có thể tiếp tục sử dụng cùng thư viện riêng.

Định hướng phát hành là một ứng dụng mọi người có thể tải về và tự bổ sung lý thuyết, câu hỏi của họ, không cần tài khoản. Bản hiện tại có gói portable mở bằng trình duyệt, hoặc có thể chạy máy chủ local từ mã nguồn; mục Lý thuyết cho phép soạn và đọc nội dung riêng. Bộ cài native `.exe` và đồng bộ đám mây chưa được triển khai.

## Bắt đầu nhanh

- **Dùng bản portable:** xem [cách tải và mở ZIP](#bản-portable-và-chế-độ-ngoại-tuyến); không cần Node.js hoặc tài khoản.
- **Chạy từ mã nguồn:** cài Node.js 20 trở lên, mở `start-local.cmd` hoặc chạy `npm start`; xem [hướng dẫn local](docs/LOCAL-SERVER.md).

Các lệnh sau chạy từ thư mục gốc của kho mã:

| Lệnh | Mục đích |
| --- | --- |
| `npm start` | Chạy máy chủ local tại `http://127.0.0.1:4173` |
| `npm test` | Chạy các kiểm tra lõi dữ liệu và API bằng assertions Node.js trong `tests/unit/` |
| `npm run build:portable` | Tạo gói ZIP portable trong `dist/downloads/` |
| `npm run test:portable` | Kiểm tra gói portable |
| `npm run test:portable:browser` | Kiểm tra tải và dùng gói portable trên trình duyệt thật |
| `npm run test:navigation:browser` | Kiểm tra vị trí cuộn của trang, thanh bên và Menu, điều hướng bàn phím và lịch sử trình duyệt |
| `npm run test:transfer:browser` | Kiểm tra nhập/xuất và chia sẻ môn trên trình duyệt thật |
| `npm run test:batch:browser` | Kiểm tra chọn và biên tập nhiều câu hỏi, gồm giao diện mobile |
| `npm run test:search:browser` | Kiểm tra tìm kiếm toàn thư viện, mở nội dung và chuyển sang luyện tập |
| `npm run test:health:browser` | Kiểm tra gợi ý biên soạn, nhóm trùng, phạm vi chương và báo cáo thư viện |

### Cấu trúc kho mã

```text
tram-on-tap/
├── dist/                    # Ứng dụng tĩnh và gói tải xuống
├── docs/                    # Hướng dẫn local và tiến độ học tập
├── scripts/                 # Công cụ đóng gói và chạy kiểm tra
├── tests/
│   ├── unit/                # Assertions Node.js cho lõi dữ liệu và API
│   ├── browser/             # Các luồng trên trình duyệt thật
│   ├── helpers/             # Tiện ích dùng chung cho kiểm tra
│   └── portable-test.cjs     # Kiểm tra gói phát hành
├── server.cjs               # Máy chủ local
├── start-local.cmd          # Mở máy chủ local trên Windows
└── package.json             # Các lệnh npm
```

`scripts/build-portable.cjs` tạo ZIP; `scripts/run-tests.cjs` chạy nhóm kiểm tra mặc định. Xem [CONTRIBUTING.md](CONTRIBUTING.md) để chọn vị trí sửa mã và kiểm tra phù hợp.

## Mã nguồn mở và tùy biến

Dự án dùng **[giấy phép MIT](LICENSE)**. Bạn được tải về, dùng, sao chép, chỉnh sửa, phát triển thêm và phân phối lại, kể cả trong sản phẩm thương mại; khi phân phối mã hoặc một phần đáng kể của mã, giữ thông báo bản quyền và toàn văn giấy phép. Phần mềm được cung cấp theo điều khoản miễn bảo đảm trong LICENSE.

MIT áp dụng cho mã nguồn, tài liệu và nội dung gốc do người đóng góp dự án tạo ra, trừ phần có giấy phép riêng. Phông Be Vietnam Pro giữ giấy phép OFL-1.1; xem [thông báo thành phần bên thứ ba](THIRD_PARTY_NOTICES.md) và [toàn văn OFL](licenses/BeVietnamPro-OFL.txt). Tài liệu tham khảo và dữ liệu người dùng tự thêm không tự được cấp lại MIT khi dùng app. Bản gốc giấy phép tiếng Anh nằm trong các tệp giấy phép; đoạn này là hướng dẫn đọc.

Dùng **Code → Download ZIP** trên GitHub hoặc clone kho mã để tự sửa. Xem [CONTRIBUTING.md](CONTRIBUTING.md) cho cấu trúc mã, cách chạy, kiểm thử và gửi pull request. Gói portable cũng kèm LICENSE cùng các thông báo giấy phép để giữ lại khi chia sẻ bản đã chỉnh sửa.

## Chạy máy chủ local

1. Máy cần Node.js 20 trở lên. Không cần cài thư viện phụ thuộc.
2. Mở `start-local.cmd`, hoặc chạy `npm start` trong thư mục dự án.
3. Mở **http://127.0.0.1:4173** và giữ cửa sổ máy chủ mở khi dùng.

Xem [hướng dẫn bản local](docs/LOCAL-SERVER.md) để đổi cổng, sao lưu và tìm vị trí tệp.

## Phần quản lý mới

- **Môn học & chương:** thêm, sửa, xóa môn; chia chương, mô tả và đặt ngày kiểm tra.
- **Lý thuyết:** soạn, chỉnh sửa, đọc và xóa bài theo môn; gắn với chương hoặc để chung, thêm thẻ, xem trước Markdown và chuyển sang luyện tập.
- **Ngân hàng câu hỏi:** quản lý nội dung, bốn lựa chọn, đáp án đúng, giải thích, nguồn và mức độ; tìm kiếm, lọc chương và phân trang.
- **Kiểm tra thư viện:** xem thông tin biên soạn còn thiếu, nhóm câu trùng và chương chưa có nội dung; lọc theo môn/loại gợi ý, mở nội dung và tải báo cáo JSON.
- **Quản lý đề:** đặt tên, thời gian 1–180 phút và số câu từng chương. Kiểm tra đủ câu trước khi lưu.
- **Tệp tài liệu:** tải lên, liệt kê, tải xuống và xóa theo môn trên máy chủ local. Hỗ trợ PDF, Office, TXT, CSV, JSON, ảnh và ZIP; tối đa 25 MB mỗi tệp.
- **Sao lưu:** xuất/nhập JSON chứa môn, chương, bài lý thuyết đã lưu, câu hỏi và đề; có thêm bản sao tiến độ riêng gồm lịch sử, mục tiêu và dấu nhớ của tất cả môn. Kiểm tra dữ liệu và xác nhận trước khi thay thế.
- **Lịch sử:** bài đã làm giữ nguyên nội dung và đáp án dù ngân hàng được sửa hoặc xóa. Giữ 50 lượt gần nhất trong trình duyệt, gồm các môn.

Không có phần tài khoản theo yêu cầu. Máy chủ chỉ nhận kết nối từ chính máy này. Hai cửa sổ lưu cùng lúc sẽ được kiểm tra phiên bản để tránh ghi đè thay đổi mới hơn.

Bản local lưu môn/lý thuyết/câu hỏi/đề ở `data/library.json`; tệp ở `data/uploads`, danh sách tệp ở `data/files.json`. Thư mục `data/` được bỏ qua khi đưa mã lên GitHub. Muốn sao lưu đầy đủ thư viện và tệp, dừng máy chủ rồi sao chép toàn bộ thư mục `data/`.

JSON thư viện không chứa bản nháp lý thuyết, tệp đính kèm hay lịch sử trình duyệt. Để chuyển cả kết quả học tập, tải thêm **bản sao tiến độ JSON** trong **Sao lưu & khôi phục → Tiến độ học tập**. Bản website tĩnh lưu thư viện trong trình duyệt; phần tải tệp lên ổ đĩa cần bản chạy bằng `start-local.cmd`.

## Nhập hàng loạt và chia sẻ môn học

Trong **Ngân hàng câu hỏi**, khối **Thêm câu hỏi từ CSV / TSV** giúp chuyển nội dung từ bảng tính vào đúng môn đang chọn. Dùng mẫu CSV/TSV có sẵn, chọn tệp UTF-8 hoặc dán bảng đã sao chép; dấu phẩy, chấm phẩy và tab có thể được nhận diện tự động. Mỗi lần tối đa **5 MiB và 2.000 dòng câu hỏi**. Tạo chương trước khi nhập. Mở **Nhập hàng loạt · CSV / TSV** để hiện biểu mẫu; đóng phần này vẫn giữ nội dung trong thẻ hiện tại.

Các cột bắt buộc là `question,A,B,C,D,answer`. Có thể thêm `chapter,explanation,source,topic,level`; `chapter` là **mã số chương đang có**, không phải tiêu đề. Nếu dòng không có mã chương, chọn chương mặc định trong biểu mẫu. Đáp án nhận **A–D hoặc 1–4**, mức độ nhận **Cơ bản** hoặc **Vận dụng**. Bốn lựa chọn phải khác nhau. Dùng dấu ngoặc kép cho ô có dấu phân cách hoặc xuống dòng, và gõ hai dấu ngoặc kép liền nhau để giữ một dấu ngoặc kép trong ô. Nên tải mẫu từ ứng dụng để dùng đúng định dạng.

**Phân tích & xem trước** hiển thị số câu có thể thêm, câu trùng và dòng lỗi, kèm số dòng và lý do; có thể tải báo cáo JSON. Mặc định bỏ qua câu trùng và chặn cả đợt nếu còn dòng lỗi. Chỉ khi bật tùy chọn nhập những dòng hợp lệ mới được bỏ qua các dòng sai. Câu trùng được nhận diện trong cùng chương theo nội dung, bốn lựa chọn và đáp án đúng, kể cả khi thứ tự lựa chọn đổi; không xóa dấu tiếng Việt. Sửa nội dung hoặc tùy chọn sẽ yêu cầu kiểm tra lại. Chỉ nút xác nhận nhập mới lưu thư viện; lỗi lưu hoặc xung đột cửa sổ được báo và giữ nội dung đang nhập.

Có thể xuất câu hỏi của **cả môn hoặc một chương** thành CSV UTF-8 để sửa hoặc chia sẻ. Bản xuất thêm dấu bảo vệ trước ô có nguy cơ được bảng tính hiểu thành công thức, cùng cột định dạng `__tram_format`. Giữ nguyên cột này khi muốn nhập lại đúng nội dung gốc; CSV bên ngoài không có dấu định dạng sẽ giữ nguyên dấu nháy đơn do người dùng gõ. Đây là dữ liệu câu hỏi, không phải CSV kết quả làm bài.

Trong **Sao lưu & khôi phục**, khối chia sẻ môn học cho phép:

- Xuất **gói một môn JSON** gồm chương, câu hỏi, cấu trúc đề và bài lý thuyết đã lưu.
- Chọn gói môn để xem tên và số lượng nội dung, rồi thêm thành **môn mới với mã riêng**. Môn đang có được giữ nguyên; đây là thao tác thêm, khác với khôi phục toàn bộ thư viện.
- Nhân bản môn đang chọn thành một bản riêng để biên soạn tiếp.
- Xuất các bài lý thuyết đã lưu của môn thành Markdown, xếp theo chương và phần tài liệu chung.

Gói môn phiên bản 1 dùng định dạng `tram-on-tap-course`, giới hạn 5 MiB và 2.000 câu hỏi/đề/chương; tổng thư viện vẫn tối đa 1.000 bài lý thuyết. Gói chia sẻ **không gồm ngày kiểm tra cá nhân, tiến độ, lịch sử, dấu nhớ, sổ tay, bản nháp hay tệp đính kèm**. Nhập hoặc nhân bản tạo mã môn/câu hỏi mới nên không chuyển tiến độ; muốn chuyển kết quả, dùng bản sao toàn bộ thư viện và bản sao tiến độ có mã tương ứng. Các thao tác nhập/xuất nội dung không ghi thêm lượt học hoặc thay đổi lịch ôn.

## Tìm trong toàn bộ thư viện

Mở **Tìm trong thư viện** từ thanh điều hướng, nút **Tìm thư viện** ở phía trên hoặc danh sách điều hướng nhanh **Ctrl K**. Phím **Ctrl + Shift + F** (**⌘ + Shift + F** trên Mac) mở trang tìm khi bạn không đang nhập văn bản, ghép chữ hoặc mở hộp thoại.

Tìm đồng thời **câu hỏi và bài lý thuyết đã lưu của mọi môn**, hoặc thu hẹp theo môn và loại nội dung. Chọn một môn để lọc thêm chương; **Lý thuyết chung** chỉ gồm bài không gắn chương. Từ khóa tối đa 300 ký tự và 20 từ, hỗ trợ tiếng Việt có/không dấu, kể cả chữ **đ**. Các từ được kết hợp theo điều kiện cùng xuất hiện trong một kết quả, có thể nằm ở các trường khác nhau: nội dung, lựa chọn, lời giải, nguồn, chủ đề, tiêu đề/thẻ lý thuyết, mã nội dung hoặc tên môn/chương.

Nhấn **Tìm trong thư viện** để áp dụng; sửa biểu mẫu chưa tự thay kết quả bên dưới. Kết quả có nhãn loại nội dung, môn/chương và trích đoạn, ưu tiên khớp nội dung chính rồi chủ đề/thẻ và phần còn lại. Mỗi trang tối đa 12 kết quả. Số câu hỏi/bài lý thuyết được tính trong cùng từ khóa, môn và chương trước khi giới hạn loại nội dung. Để trống từ khóa để duyệt thư viện. Bộ lọc nằm trong URL để nút Quay lại/Tiến tới và tải lại trang phục hồi đúng phạm vi; liên kết chỉ giữ bộ lọc, không chuyển nội dung giữa thiết bị.

**Xem câu hỏi** mở cửa sổ đọc với đầy đủ bốn lựa chọn; đáp án, giải thích và nguồn mặc định thu gọn. Có thể lưu/bỏ dấu nhớ theo đúng môn, mở **Tra cứu chương** hoặc **Luyện chương này**. Bắt đầu lượt luyện khi còn bài dở vẫn cần xác nhận; hủy giữ nguyên bài cũ. Lỗi lưu dấu nhớ hoặc thay đổi ở cửa sổ khác được báo trong cửa sổ đọc, giữ lựa chọn trước đó. Chọn bài lý thuyết sẽ mở trang đọc của đúng môn; URL bài có mã riêng cũng nhận diện môn khi tải lại hoặc dùng lịch sử điều hướng.

Tìm kiếm và xem nội dung không tự ghi lượt học hay thay đổi lịch ôn. Bản nháp, ghi chú riêng, tệp đính kèm và nội dung chỉ còn trong lịch sử không nằm trong kết quả tìm. Nếu tiến độ bị lỗi, vẫn đọc/tìm được kiến thức nhưng cần khôi phục tiến độ trước khi luyện. Nội dung đã xóa và bộ lọc môn/chương không còn hợp lệ được báo để bạn chọn lại, không tự mở rộng sang toàn bộ thư viện.

## Kiểm tra thư viện

Mở **Kiểm tra thư viện** trong nhóm **Quản lý của bạn** hoặc tìm trang bằng **Ctrl K**. Nút **Kiểm tra môn này** ở **Ngân hàng câu hỏi** mở sẵn phạm vi môn đang xem. Trang cung cấp gợi ý biên soạn, không chấm điểm chất lượng và không kết luận kiến thức hay đáp án đúng/sai.

Sáu loại gợi ý gồm câu thiếu **lời giải**, **nguồn** hoặc **chủ đề**; **nhóm câu trùng khớp**; chương **chưa có câu hỏi** hoặc **chưa có bài lý thuyết đã lưu**. Các trường thông tin này là tùy chọn, nên thiếu thông tin không có nghĩa dữ liệu không hợp lệ. Bài lý thuyết chung của môn không được tính là nội dung của từng chương; bản sao cũ không có lý thuyết vẫn kiểm tra được.

Nhóm trùng chỉ gồm các câu trong **cùng môn và cùng chương**, khớp nội dung, tập lựa chọn và nội dung lựa chọn đúng sau khi chuẩn hóa Unicode NFC và khoảng trắng. Thứ tự lựa chọn có thể khác; dấu tiếng Việt và chữ hoa/thường vẫn được phân biệt. Lời giải, nguồn và chủ đề không quyết định trùng khớp. Ứng dụng không tự gộp hay xóa câu.

Chọn môn và loại gợi ý rồi áp dụng bộ lọc; mỗi trang tối đa 12 gợi ý. Một câu có thể xuất hiện trong nhiều gợi ý, còn một nhóm trùng được tính là một nhóm; số câu liên quan được đếm riêng theo mã duy nhất. Tổng quan và số lượng từng loại tính trong phạm vi môn trước bộ lọc loại. Bộ lọc/trang nằm trong URL để Quay lại, Tiến tới và tải lại khôi phục đúng phạm vi.

**Xem câu hỏi** dùng chung hộp đọc câu hỏi hiện tại; các lối tra cứu chương mở tìm kiếm đã giữ đủ môn, chương và loại nội dung. Quét, lọc, mở xem và xuất báo cáo không ghi thêm lượt học hay sửa thư viện. Nếu bạn chủ động lưu dấu nhớ hoặc bắt đầu luyện trong hộp đọc, ứng dụng dùng các thao tác học tập hiện có; đồng hồ bài thi đang làm vẫn tiếp tục chạy. Khi thư viện trong app thay đổi, báo cáo cũ được đánh dấu cần quét lại và các thao tác dựa trên báo cáo cũ bị chặn đến khi chọn **Quét lại**.

**Tải báo cáo JSON** xuất tất cả các trang của loại gợi ý đang lọc, tối đa 5 MiB. Tệp ghi rõ thời điểm, phạm vi và số lượng; không chứa lịch sử, tiến độ hay bản nháp. Đây là báo cáo biên soạn, không phải bản sao thư viện để nhập vào mục khôi phục.

## Biên tập nhiều câu hỏi trong ngân hàng

Trong **Ngân hàng câu hỏi**, đánh dấu các câu cần xử lý, chọn các câu ở trang hiện tại hoặc chọn toàn bộ kết quả phù hợp bộ lọc. Lựa chọn được giữ khi phân trang hoặc đổi bộ lọc trong thẻ hiện tại và được tách riêng theo môn; giao diện cho biết có bao nhiêu câu đã chọn nằm ngoài kết quả đang xem. **Bỏ chọn tất cả** để bắt đầu một nhóm mới. Mỗi thao tác tối đa **2.000 câu**.

- **Chuyển chương:** chuyển nhóm câu sang một chương khác trong cùng môn, giữ mã câu và nội dung.
- **Nhân bản vào chương:** tạo các bản sao có mã mới để biên soạn riêng, giữ nguyên nhóm gốc.
- **Sửa chủ đề / mức độ:** chỉ áp dụng trường bạn chủ động bật; có thể để chủ đề trống để bỏ chủ đề cũ. Nội dung, đáp án và lời giải được giữ nguyên.
- **Xuất CSV đã chọn:** tải đúng nhóm đã đánh dấu, kể cả các câu ở trang khác hoặc ngoài bộ lọc hiện tại. Dùng cùng định dạng CSV UTF-8 và dấu bảo vệ công thức như bản xuất cả môn.
- **Xóa câu đã chọn:** xóa nhóm khỏi ngân hàng sau khi xem trước và xác nhận thêm một lần.

**Xem trước thay đổi** cho biết số câu thực sự thay đổi và tổng câu trước/sau ở các chương liên quan. Nếu chuyển hoặc xóa khiến một đề không đủ số câu đã cấu hình, ứng dụng nêu rõ tên đề, chương, số cần và số còn lại rồi chặn lưu. Hãy giảm số câu trong **Quản lý đề thi**, thêm câu vào chương hoặc chọn lại nhóm trước khi tiếp tục; thao tác hàng loạt không tự sửa hay xóa đề của bạn.

Bản xem trước gắn với đúng môn, nhóm câu, tùy chọn và thư viện lúc kiểm tra. Đổi lựa chọn, sửa tùy chọn hoặc thay đổi thư viện sẽ yêu cầu xem trước lại. Lỗi lưu và xung đột cửa sổ được báo tại biểu mẫu, giữ lựa chọn để bạn xử lý tiếp. Đây là chỉnh sửa thư viện; không tự ghi lượt học hay đổi lịch sử. Chuyển chương và sửa chủ đề/mức độ giữ mã và nội dung nhận diện nên giữ tiến độ tương ứng; bản sao có mã mới bắt đầu với tiến độ riêng. Bài đang làm và lịch sử đã nộp vẫn dùng bản chụp câu hỏi lúc bắt đầu. Hãy xuất bản sao thư viện trước các đợt biên tập lớn nếu cần khôi phục nội dung cũ.

## Lý thuyết của bạn

Mở **Lý thuyết** trên thanh điều hướng rồi chọn **Soạn lý thuyết**. Mỗi bài có tiêu đề tối đa 200 ký tự, nội dung tối đa 100.000 ký tự, một chương hoặc **Lý thuyết chung cho môn**, và tối đa 12 thẻ khác nhau, mỗi thẻ 40 ký tự, ngăn cách bằng dấu phẩy. Có thể chỉnh sửa hoặc xóa bài đã lưu; thao tác xóa cần xác nhận và không xóa câu hỏi. Thư viện chứa tối đa 1.000 bài lý thuyết.

Trình soạn hỗ trợ Markdown giới hạn: tiêu đề, in đậm, danh sách, trích dẫn, mã trong dòng và khối mã. Nút **Xem trước** dùng cùng cách hiển thị với trang đọc; HTML được hiện như văn bản, không chạy HTML/JavaScript. Trang đọc có mục lục **Trong bài này** từ các tiêu đề để chuyển nhanh đến từng mục. Với bài gắn chương có câu hỏi, **Luyện tập chương này** mở lượt luyện của chính chương đó, còn **Tra cứu câu hỏi trong chương** mở trang tra cứu đã lọc đúng chương; bài chung hoặc chương chưa có câu hỏi dẫn đến trang luyện theo chương. Đọc hoặc chỉnh sửa lý thuyết không tự cập nhật kết quả học tập hay lịch ôn.

Danh sách lý thuyết tách theo môn, tìm có hoặc không dấu trong tiêu đề, nội dung và thẻ. Kết hợp từ khóa với bộ lọc chương (kể cả **Lý thuyết chung**) và thẻ, rồi nhấn **Tìm & lọc**. Có thể sắp xếp theo lần cập nhật mới nhất hoặc tiêu đề A–Z; danh sách hiển thị 12 bài mỗi trang. Trang luyện theo chương cũng có lối tắt đến các bài lý thuyết đã gắn với chương.

Bản nháp tự lưu riêng theo môn và bài trong trình duyệt hiện tại, kể cả khi dùng máy chủ local. **Để sau · giữ bản nháp** cho phép quay lại soạn tiếp; bản nháp còn khớp phiên bản bài gốc sẽ tự khôi phục khi mở trình soạn. Chỉ **Lưu bài lý thuyết** mới đưa nội dung vào thư viện. Nếu bài gốc đã thay đổi, có thể giữ bản đang soạn hoặc khôi phục bản nháp thành bài mới. Khi bản nháp lỗi hoặc xung đột giữa cửa sổ, ứng dụng ngừng tự ghi đè, giữ nội dung đang nhập và cho tải bản nháp gốc hoặc bỏ bản nháp cũ. Nếu bộ nhớ bị chặn/đầy, hãy lưu bài hoặc sao chép nội dung trước khi rời trình soạn.

Bài đã lưu được lưu bền vững cùng thư viện: trong trình duyệt khi mở `dist/index.html`, hoặc ở `data/library.json` khi chạy máy chủ local. **Sao lưu & khôi phục** xuất/nhập các bài này cùng môn, chương, câu hỏi và đề trong JSON thư viện tối đa 5 MB. Định dạng thư viện vẫn là phiên bản 2, với mảng `materials` tùy chọn; bản sao cũ không có mảng này vẫn nhập được và được hiểu là không có bài lý thuyết. Nhập thư viện thay thế cả lý thuyết hiện tại, không gộp; hãy xuất bản sao hiện tại trước nếu cần giữ lại. Bản nháp chưa lưu không nằm trong JSON thư viện, bản sao tiến độ hay bản sao bộ công cụ.

Khi xóa chương, bài lý thuyết của chương được chuyển về **Lý thuyết chung** của môn. Khi xóa môn, các bài lý thuyết thuộc môn đó bị xóa cùng thư viện của môn. Các thay đổi này đều cần xác nhận trong phần quản lý.

## Môn Kiểm thử có sẵn

- 168 câu tự biên soạn, có lời giải và nguồn tham chiếu.
- 12 đề cố định; 6 đề đầu của dữ liệu gốc bao phủ 168 câu. Sau khi chỉnh ngân hàng, độ phủ được tính lại từ nội dung hiện có.
- Mỗi đề 30 câu, mỗi bài đúng 6 câu, thời gian 45 phút. Hết giờ tự nộp; thời gian vẫn chạy khi rời trang.
- Đề ngẫu nhiên ưu tiên câu khác lượt thi thử gần nhất, đảo lựa chọn.
- Luyện riêng từng bài: 12 câu, không giới hạn giờ, giải thích sau lần trả lời đầu.
- Tự lưu bài đang làm và lịch sử trên trình duyệt hiện tại.

## Bản portable và chế độ ngoại tuyến

1. Trong **Cài đặt**, tìm thẻ **Dùng Trạm ôn tập trên máy tính** và chọn **Tải app cho máy tính · ZIP**. Liên kết tải dùng tệp `downloads/tram-on-tap-0.10.2-portable.zip`; khi đang mở trực tiếp từ tệp trên máy, thẻ hiển thị trạng thái đang dùng bản trên máy.
2. Giải nén toàn bộ gói ZIP, giữ nguyên thư mục `Tram-on-tap` và các tệp bên trong.
3. Trên Windows, mở `Tram-on-tap/Mo-Tram-On-Tap.cmd`; hoặc mở `Tram-on-tap/app/index.html` bằng Chrome, Edge hay Firefox. Dùng bản portable không cần Node.js hoặc tài khoản.

Gói có thư mục `app/` chứa `index.html` cùng các tài nguyên ứng dụng, và các tệp `Mo-Tram-On-Tap.cmd`, `HUONG-DAN.txt`, `VERSION.txt`, `SHA256SUMS.txt`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/BeVietnamPro-OFL.txt`. Đây là bản chạy trong trình duyệt, không phải bộ cài `.exe`. Logic và nội dung mẫu đi cùng gói nên có thể học khi mất mạng; phông Google trực tuyến cần mạng, còn phông hệ thống dự phòng vẫn dùng được ngoại tuyến.

Dữ liệu gắn với trình duyệt và địa chỉ/đường dẫn mở ứng dụng, không được ghi ngược vào ZIP. Bản web, bản máy chủ local và bản giải nén có vùng lưu dữ liệu riêng; chuyển vị trí thư mục cũng có thể làm trình duyệt dùng vùng lưu khác. Trước khi chuyển, vào **Sao lưu & khôi phục** xuất **thư viện**, **tiến độ học tập** và **bộ công cụ**, rồi nhập các bản tương ứng ở nơi mới (thư viện trước để có đúng mã môn/câu hỏi). Bản nháp lý thuyết chưa lưu không nằm trong các bản sao; hãy lưu bài vào thư viện hoặc giữ nội dung riêng trước khi chuyển. Tệp đính kèm trên ổ đĩa cần máy chủ local và sao lưu riêng thư mục dữ liệu; máy chủ này không được đóng gói trong bản portable.

Nếu dùng trực tiếp mã nguồn, cũng có thể mở `dist/index.html` bằng trình duyệt để học ngoại tuyến. Để tạo ZIP phân phối từ mã nguồn, chạy `npm run build:portable` hoặc `node scripts/build-portable.cjs`; tên ZIP mặc định tự lấy phiên bản từ `package.json`, theo mẫu `dist/downloads/tram-on-tap-<version>-portable.zip` (bản hiện tại: `tram-on-tap-0.10.2-portable.zip`). Khi tăng phiên bản, lần đóng gói sau tạo tên mới và giữ nguyên các gói có tên phiên bản cũ.

Nếu nhận bản ZIP của mã nguồn, giải nén toàn bộ rồi mở `start-local.cmd` để dùng đầy đủ phần quản lý tệp; máy vẫn cần Node.js như hướng dẫn trên.

Tiến độ không tự đồng bộ giữa thiết bị hoặc giữa bản ngoại tuyến và bản trực tuyến; có thể chuyển thủ công bằng bản sao tiến độ JSON. Xóa dữ liệu trình duyệt sẽ xóa lịch sử chưa được sao lưu. Bộ đề phủ các chủ đề chính; không bảo đảm mọi chi tiết của tài liệu và không phải đề thi chính thức.

**Sao lưu tiến độ học tập v2:** lưu tiến độ bền vững từng nội dung câu hỏi, tối đa 50 lượt đã nộp cùng bản chụp câu hỏi/đáp án, mục tiêu hằng ngày và sổ câu cần nhớ của tất cả môn. Bản sao không chứa bài đang làm dở, cài đặt phiên Hôm nay, thư viện hay tệp tài liệu. Lịch sử khôi phục vẫn xem và chấm theo nội dung lúc làm bài, kể cả khi môn hoặc câu hỏi đã bị xóa; chọn **Xem tất cả các môn** trong Lịch sử để xem môn chưa có trong thư viện đích. Dấu nhớ cần thư viện có đúng mã môn/câu hỏi để hiện nội dung.

Chọn tệp tiến độ JSON tối đa 20 MB rồi **Kiểm tra & khôi phục**. Sau khi xác nhận, tiến độ bền vững, lịch sử đã nộp, mục tiêu và dấu nhớ hiện tại được thay thế; bài đang làm dở (kể cả lượt Hôm nay), cài đặt và thư viện trên trình duyệt đích được giữ lại. Bản sao v1 vẫn nhập được: lịch ôn được dựng lại chỉ từ lịch sử trong tệp, không thể phục hồi các lượt đã bị loại trước đó. Hộp xác nhận nêu rõ giới hạn này. Hãy xuất bản sao hiện tại trước khi thay thế nếu cần giữ cả hai bộ dữ liệu. Tệp sai định dạng bị từ chối trước khi ghi; lỗi ghi bộ nhớ sẽ hoàn tác các khóa đã ghi và báo lỗi. Tính năng dùng được cả khi mở `dist/index.html` và chạy máy chủ local; tiến độ vẫn thuộc bộ nhớ trình duyệt.

## Điều hướng trên máy tính và điện thoại

Thanh bên trên máy tính giữ vị trí khi chọn mục ở cuối danh sách. Khi mở lại **Menu** trên điện thoại, bạn sẽ thấy mục đang dùng. Chọn lại đúng trang hiện tại sẽ giữ vị trí đọc, kể cả khi mới mở Trạm và địa chỉ chưa có phần `#home`.

Nhấn **Ctrl K** (**⌘ K** trên Mac) để tìm trong 23 trang và 20 công cụ. Có thể gõ không dấu, chẳng hạn `tep tai lieu`, rồi nhấn **Enter** để mở kết quả đầu tiên. Dùng **↓** và **↑** để chọn kết quả khác hoặc quay lại ô tìm. Nhấn **Escape** để đóng. Ô tìm và nút **Đóng** luôn hiển thị khi cuộn danh sách.

Ở bề rộng dưới 1.050 px, giao diện web thu gọn thanh thương hiệu và giữ bộ chọn môn ở phía trên. Thanh điều hướng nhanh có bốn lối tắt **Trạm**, **Hôm nay**, **Lộ trình**, **Lý thuyết** và nút **Menu**. Menu mở bảng điều hướng dạng hộp thoại với đầy đủ các trang Học tập, Thư viện & hành trình, Quản lý của bạn; chọn trang cần dùng hoặc đóng bằng **Đóng** / **Escape**.

Trong màn hình làm bài, thanh điều hướng nhanh phía dưới tạm ẩn để nhường chỗ cho câu hỏi. Nút **Phiếu trả lời** thu/mở bảng số câu để chuyển nhanh, xem câu đã trả lời và câu đánh dấu. Khi chuyển câu, ứng dụng giữ trạng thái đóng/mở của phiếu và chỉ cuộn khi cần để bạn nhìn thấy câu mới. Nếu thiết bị bật giảm chuyển động, ứng dụng chuyển ngay đến câu hỏi.

Các điều khiển chính trên màn hình nhỏ được thiết kế với vùng chạm tối thiểu 44 px và chữ trong ô nhập ở cỡ 16 px để dễ chọn và soạn nội dung. Bộ chọn môn vẫn nằm trong phần đầu trang khi dùng thanh điều hướng thu gọn.

Đây là cải tiến giao diện web dùng trên màn hình nhỏ, không yêu cầu tài khoản và không thêm định dạng lưu dữ liệu hay bản sao lưu mới. Chưa cung cấp APK, PWA hoặc bộ cài riêng cho iOS/Android; hướng dẫn portable ở trên dành cho gói chạy bằng trình duyệt trên máy tính. Thư viện, tiến độ và bản nháp vẫn chịu các giới hạn lưu trữ trình duyệt đã nêu.

## Trạm của bạn và lộ trình ôn tập

Trang chủ **Trạm ôn tập của bạn** tổng hợp câu đến hạn, câu sai/bỏ trống cần xem lại, số câu hỏi và bài lý thuyết của tất cả môn. Mục **Ưu tiên cho lượt học tới** gợi ý tối đa ba môn theo thứ tự: có câu đến hạn → có câu sai/bỏ trống → có lịch kiểm tra hôm nay hoặc sắp tới → còn câu chưa trả lời → luyện tập duy trì, đọc lý thuyết hoặc thêm nội dung. Trong các nhóm đến hạn, sai/bỏ trống và chưa trả lời, môn có nhiều câu tương ứng được xếp trước; riêng lịch kiểm tra lấy ngày gần nhất. Ngày kiểm tra tính theo ngày lịch địa phương trên thiết bị; ngày đã qua vẫn có nhãn nhưng không tự nâng mức ưu tiên.

Nếu còn bài dở, **Tiếp tục bài đang làm** đưa bạn trở lại đúng bài và môn, kể cả khi đang chọn môn khác. Khối **Môn đang chọn** giữ các công cụ đã ghim, mục tiêu hôm nay, phiên Hôm nay và lối tắt đến lộ trình của môn. Khi môn có cấu trúc đề, có thể bắt đầu đề ngẫu nhiên hoặc chọn đề trong kho; đề ngẫu nhiên dùng cấu trúc đầu tiên của môn. Môn chưa có câu hỏi được hướng dẫn đọc/soạn lý thuyết, thêm chương hoặc bổ sung câu hỏi.

Mở **Lộ trình ôn tập** trên thanh điều hướng (`#roadmap`), từ thẻ môn trên trang chủ hoặc bằng **Ctrl K** (**⌘ K** trên Mac). Từng chương có liên kết đến bài lý thuyết, mức bao phủ, kết quả gần nhất và số câu trong các nhóm **Ôn câu đến hạn**, **Xem lại câu sai & bỏ trống**, **Khám phá câu chưa trả lời**, **Luyện tập duy trì**. Chọn nhóm có câu để bắt đầu lượt luyện tối đa 12 câu của đúng chương. Lý thuyết chung của môn được đặt riêng; môn chưa có chương vẫn có thể đọc/soạn lý thuyết chung và có lối tắt thêm chương.

Số liệu của Trạm và Lộ trình lấy từ tiến độ bền vững của **nội dung hiện tại**, độc lập với giới hạn 50 lượt lịch sử; câu trả lời trong bài chưa nộp chưa được tính. **Mức bao phủ** là số câu đã từng chọn đáp án chia cho số câu hiện có, còn **tỷ lệ đúng** xét kết quả gần nhất trên các câu đã ôn, gồm cả lần bỏ trống. **Chưa trả lời** bao gồm câu chỉ từng bỏ trống, khác với **chưa gặp** trong Hôm nay là chưa có lượt ôn hoàn thành. Một câu bỏ trống có thể đồng thời đến hạn, sai/bỏ trống và chưa trả lời, nên không cộng các nhóm để tính tổng. Các chỉ số giúp chọn việc cần ôn, không chứng nhận đã nắm vững kiến thức hoặc bảo đảm kết quả thi. Hai màn hình dùng dữ liệu thư viện/tiến độ hiện có, không tạo định dạng lưu hay bản sao lưu riêng.

Sau khi nộp hoặc mở lại kết quả, mục **Bước tiếp theo** liên kết về lộ trình và, khi có nội dung phù hợp, lịch ôn hoặc lý thuyết của môn tương ứng nếu môn còn trong thư viện; bài luyện theo chương giữ ngữ cảnh chương khi mở lộ trình hoặc lý thuyết. Bắt đầu lượt khác khi còn bài dở cần xác nhận thay thế. Hủy xác nhận hoặc lỗi lưu lượt mới sẽ giữ bài dở và môn đang chọn trước đó.

Nếu tiến độ bị lỗi hoặc chưa đọc được, các chỉ số học tập của Trạm/Lộ trình hiện **—** thay vì số 0; nút luyện tạm khóa và có lối tắt **Khôi phục tiến độ**. Số câu hỏi/bài lý thuyết vẫn phản ánh thư viện hiện có, và vẫn có thể đọc lý thuyết trong lúc xử lý dữ liệu tiến độ.

## Gợi ý ôn tập

**Hôm nay** có trang riêng trong điều hướng và nằm trong khối môn đang chọn trên Trạm khi môn có câu hỏi và đọc được tiến độ. Chọn **5, 15 hoặc 30 phút** và tỷ lệ **câu chưa gặp 0–100%**; cài đặt lưu riêng theo môn. Số câu được ghi rõ là **ước tính khoảng 1 câu/phút**, không phải đồng hồ đếm ngược và không tự nộp. Phiên lấy câu sai/bỏ trống đến hạn trước, rồi câu đến hạn khác và phần câu chưa gặp đã chọn, xen kẽ các chương trong từng nhóm. Nhóm thiếu câu sẽ lấy thêm từ nhóm còn lại, kể cả tỷ lệ 0%/100%; câu chưa đến hạn chưa được đưa vào.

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

Phiên bản hiện tại: **v0.10.2**. Trang **Tiến độ ôn tập** cho biết độ phủ câu hỏi, tỷ lệ đúng ở lần làm gần nhất và chương cần củng cố theo môn đang chọn. Độ phủ và kết quả gần nhất dùng tiến độ bền vững theo nội dung hiện tại, không mất khi lượt cũ bị loại khỏi lịch sử. Số lượt hoàn thành, điểm cao nhất và mục tiêu hằng ngày vẫn chỉ dựa trên tối đa 50 lượt lịch sử còn lưu; giao diện ghi rõ phạm vi này.

## Công cụ trong luồng học

Các chức năng được đặt ngay trong màn hình phục vụ công việc tương ứng, theo bảng dưới đây. Thanh điều hướng chia thành học tập, thư viện/hành trình và quản lý. Trên trang chủ, **Thêm môn của bạn**, **Nhập thư viện có sẵn** và **Viết lý thuyết của bạn** dẫn đến nơi tạo thư viện riêng; phần nhập thư viện nhận bản sao JSON của Trạm ôn tập.

Bộ lọc câu hỏi theo từ khóa không dấu, chương, chủ đề, mức độ, câu đã lưu và bộ sưu tập áp dụng cho tự kiểm tra, thẻ ghi nhớ, tự viết, đề tùy chỉnh, tạo bộ sưu tập và phiếu in. Bộ lọc đã áp dụng được giữ khi chuyển giữa các màn hình này trong phiên, đặt lại khi đổi môn hoặc tải lại. Chọn bộ sưu tập trong Sổ tay hoặc nhóm cần ôn trong Tiến độ sẽ mở Thẻ ghi nhớ tại Luyện tập và giữ đúng nhóm câu được chọn.

**Tìm tất cả tính năng & ghim lối tắt** trong **Cài đặt** mở danh mục tùy chọn tại `#toolkit`; liên kết cũ đến trang này vẫn dùng được. Danh mục có tổng quan môn, tìm bằng từ khóa không dấu, bốn nhóm công việc và mục **Đã ghim**. Nhấn ngôi sao để ghim công cụ thường dùng. Đổi nhóm và tìm trong danh mục giữ nội dung đang nhập trên chính trang đó; mỗi màn hình học chính chỉ dựng các công cụ liên quan và không bị nhóm/từ khóa của danh mục che đi.

Danh sách ghim dùng chung giữa các môn trong cùng trình duyệt và nằm trong JSON sao lưu bộ công cụ. Bản sao cũ chưa có danh sách ghim vẫn khôi phục được. Nhóm công cụ và từ khóa của danh mục chỉ giữ trong phiên trang, đặt lại khi tải lại, đổi môn hoặc khôi phục bộ công cụ; phần ghim đã lưu vẫn được giữ theo dữ liệu hiện tại.

Liên kết đến từng công cụ có dạng `#trang?tool=ma`, ví dụ `#chapters?tool=flash`, `#notebook?tool=notes` và `#exams?tool=print`; mở liên kết hoặc tải lại sẽ đưa tiêu điểm đến tiêu đề công cụ trong màn hình tương ứng. **Ctrl K** (**⌘ K** trên Mac) tìm cả trang lẫn công cụ để mở trực tiếp.

| # | Chức năng | Màn hình | Cách dùng |
| --- | --- | --- | --- |
| 1 | Tự kiểm tra ngẫu nhiên | Luyện tập & ghi nhớ | Chọn đáp án rồi xem kết quả và lời giải. |
| 2 | Thẻ ghi nhớ | Luyện tập & ghi nhớ | Lật thẻ, đánh dấu đã nhớ, trộn và học lại các thẻ khó. |
| 3 | Tự viết đáp án | Luyện tập & ghi nhớ | Viết ý chính rồi tự đối chiếu đáp án; không chấm tự động. |
| 4 | Đề thi tùy chỉnh | Kho đề thi thử | Chọn 1–200 câu từ nhóm đã lọc, đặt 1–180 phút; nộp để chấm và lưu lịch sử. |
| 5 | Sổ ghi chú cá nhân | Sổ tay & bộ sưu tập | Thêm, sửa, xóa, tìm ghi chú và gắn với mã câu hỏi. |
| 6 | Bộ sưu tập câu hỏi | Sổ tay & bộ sưu tập | Lưu danh sách mã câu đã lọc để chọn lại khi học. |
| 7 | Hẹn giờ tập trung | Tập trung | Đặt 1–120 phút, tạm dừng và tiếp tục. |
| 8 | Pomodoro 25/5 | Tập trung | Tự chuyển từ 25 phút tập trung sang 5 phút nghỉ, rồi dừng chờ chu kỳ tiếp. |
| 9 | Chuỗi ngày học | Tiến độ ôn tập | Đếm các ngày liên tiếp có lượt đã nộp của môn đang chọn. |
| 10 | Lịch hoạt động 28 ngày | Tiến độ ôn tập | Chọn ngày để xem và mở lại kết quả các lượt đã nộp. |
| 11 | Mục tiêu tuần | Tiến độ ôn tập | Đặt số lượt hoàn thành mỗi tuần, tính từ thứ Hai. |
| 12 | Xu hướng điểm | Tiến độ ôn tập | Xem tối đa 7 điểm gần nhất, theo thứ tự từ cũ đến mới. |
| 13 | Phân tích chủ đề | Tiến độ ôn tập | Xem số câu đã ôn, tỷ lệ đúng gần nhất và chọn nhóm để học tiếp. |
| 14 | Phân tích độ khó | Tiến độ ôn tập | So sánh tiến độ và tỷ lệ đúng theo mức độ câu hỏi. |
| 15 | So sánh hai lượt học | Lịch sử làm bài | Chọn hai lượt để đối chiếu điểm, số câu đúng và bỏ trống. |
| 16 | Xuất lịch ôn & ngày thi | Lịch ôn tập | Tải tệp `.ics` gồm ngày thi và các câu đến hạn trong 7 ngày tới. |
| 17 | Báo cáo kết quả CSV | Lịch sử làm bài | Tải bảng kết quả của môn, chấm bằng bản chụp gốc của bài làm. |
| 18 | Phiếu ôn tập để in | Kho đề thi thử | Chuẩn bị tối đa 100 câu, tùy chọn đáp án ở trang riêng; in/lưu PDF qua hộp thoại trình duyệt. Đổi số câu hoặc tùy chọn đáp án cần chuẩn bị lại trước khi in. |
| 19 | Không gian học & phím tắt | Cài đặt | Nền tối, chữ lớn, bảng gọn và điều hướng nhanh bằng `Ctrl K` (`⌘ K` trên Mac). |
| 20 | Sao lưu bộ công cụ | Sao lưu & khôi phục | Xuất/khôi phục JSON riêng cho ghi chú, bộ sưu tập, mục tiêu tuần, tùy chọn và hẹn giờ. |

Tự kiểm tra, thẻ ghi nhớ và tự viết không cập nhật tiến độ hay lịch ôn; bộ thẻ chỉ giữ trạng thái trong phiên đang mở. Đề tùy chỉnh dùng luồng làm bài, tự lưu bài dở và nộp bài như đề thi thường. Chuỗi ngày, lịch hoạt động, mục tiêu tuần, xu hướng, so sánh và CSV dựa trên tối đa 50 lượt lịch sử còn lưu của tất cả môn, chỉ lấy dữ liệu môn đang chọn. Phân tích chủ đề/độ khó dùng tiến độ bền vững theo nội dung câu hiện tại; các đề khác nhau không phải phép đo độ tiến bộ tương đương.

Ghi chú, bộ sưu tập và mục tiêu tuần được tách theo môn; hai hẹn giờ và tùy chọn dùng chung. Hẹn giờ tính theo thời gian thực, giữ qua chuyển trang/tải lại; thanh phiên tập trung cho phép theo dõi và tạm dừng khi đang ở màn hình khác. Mở lại sau khi đã hết giờ sẽ cập nhật giai đoạn, không phát thông báo khi trình duyệt đã đóng. Bộ sưu tập giữ mã câu, dùng nội dung mới nhất và bỏ qua câu đã xóa. Nền tối và chế độ gọn áp dụng cho các khối công cụ trong màn hình học và danh mục tính năng; chữ lớn áp dụng thêm cho phần đọc câu hỏi khi làm bài/xem kết quả. Khi làm bài, dùng `1–4` để chọn theo thứ tự hiển thị, `←`/`→` để chuyển câu và `F` để đánh dấu; phím làm bài không tác động khi đang nhập văn bản, tạm dừng hoặc có hộp thoại mở.

Dữ liệu bộ công cụ lưu trong `localStorage` của trình duyệt tại khóa `tram-on-tap-toolkit-v1`; không tự đồng bộ giữa thiết bị hoặc địa chỉ mở ứng dụng. Bản sao ghi chú, bộ sưu tập và tùy chọn trong **Sao lưu & khôi phục** tối đa **2 MB**, chứa dữ liệu bộ công cụ của mọi môn và cần xác nhận trước khi thay thế. Nếu dữ liệu lưu lỗi, ứng dụng giữ nguyên dữ liệu gốc để tải ra và khôi phục bản hợp lệ; thay đổi từ cửa sổ khác yêu cầu tải lại trước khi lưu. Bản sao bộ công cụ không chứa thư viện, tệp, dấu nhớ, bài dở hay tiến độ/lịch sử; dùng thêm các bản sao tương ứng trong **Sao lưu & khôi phục** để chuyển đủ dữ liệu.

**Luyện câu chưa trả lời** trong trang luyện theo chương và Tiến độ chọn những nội dung chưa từng được chọn đáp án theo tiến độ bền vững, tối đa 12 câu mỗi lượt trong chương. Câu chỉ từng bỏ trống vẫn được đề xuất. Nếu đã từng chọn đáp án rồi bỏ trống ở lượt sau, câu vẫn tính vào độ phủ đã trả lời và thuộc nhóm cần ôn lại, không quay về nhóm chưa trả lời. Khác với nhóm này, **chưa gặp** trong Hôm nay/lịch ôn nghĩa là chưa từng có lượt ôn hoàn thành.

Trên Trạm, **Ưu tiên cho lượt học tới** giúp chọn môn cần ôn; **Lộ trình ôn tập** phân nhóm câu và lý thuyết theo từng chương để chọn bước tiếp theo.

**Lịch ôn tập** trên thanh điều hướng và trang chủ cho biết số câu đến hạn, chưa đến hạn và chưa gặp của môn đang chọn. Sau các lần trả lời đúng liên tiếp ở những ngày khác nhau, câu hỏi được hẹn ôn sau **1, 3, 7, 14 rồi 30 ngày**, tính từ đầu ngày theo giờ trên thiết bị. Một câu chỉ tăng tối đa một mức mỗi ngày; trả lời sai hoặc bỏ trống bắt đầu lại nhịp ôn và cần ôn ngay. Câu chưa gặp sẽ có lịch sau lần làm đầu tiên.

Chọn **Ôn … câu đến hạn** theo chương để luyện tối đa 12 câu: ưu tiên câu sai/bỏ trống, rồi câu có ngày đến hạn cũ nhất. Bài chưa nộp chưa làm thay đổi lịch. Sau khi nộp, câu trả lời đúng được hẹn sang ngày tiếp theo phù hợp; **Luyện một lượt khác** lấy phần còn đến hạn trong chương, hoặc trở về lịch nếu đã hết. Lịch tự cập nhật khi mở lại trang và khi sang ngày mới.

**Dự báo ôn tập 7 ngày** nằm trong Lịch ôn tập, gồm hôm nay và sáu ngày tiếp theo theo lịch địa phương trên thiết bị. Mỗi câu đã có lịch xuất hiện đúng một lần: câu quá hạn gộp vào hôm nay; câu hẹn muộn hơn hôm nay được nêu riêng với câu đến hạn ngay. Các ngày sau dùng ranh giới đầu ngày đến trước đầu ngày kế tiếp, kể cả nơi đổi giờ DST. Câu hẹn sau khoảng này được đếm riêng; câu chưa gặp chưa có lịch. Đây là ảnh chụp lịch hiện tại, không phải lịch sử đã học, kế hoạch cố định hay dự đoán các lần ôn lặp tương lai. Hoàn thành bài, khôi phục tiến độ hoặc thay đổi nội dung ngân hàng sẽ cập nhật dự báo.

Lịch ôn và Hôm nay dùng tiến độ bền vững từng câu, độc lập với giới hạn 50 lượt lịch sử. Lần mở đầu sau nâng cấp chỉ chuyển những lượt hợp lệ còn có trong bộ nhớ; không suy đoán các lượt đã mất và không cộng lại khi tải trang. Định danh nội dung gồm môn, mã câu, nội dung, lựa chọn theo thứ tự và đáp án: sửa các phần này bắt đầu lịch riêng; sửa lời giải/nguồn/chương không làm mất lịch cũ. Nội dung cũ vẫn được giữ trong tiến độ và lịch sử vẫn chấm bằng bản chụp gốc. Dữ liệu bền vững và bài hoàn thành lưu cùng một lần ghi; lỗi ghi giữ bài dở để thử lại. Dữ liệu lỗi/phiên bản không hỗ trợ được giữ nguyên, hiện cảnh báo và chặn ghi đè cho đến khi khôi phục bản sao hợp lệ. Chi tiết schema, quy tắc chuyển đổi và API: [LEARNING-STATE.md](docs/LEARNING-STATE.md).

Trong **Luyện tập & ghi nhớ**, mục **Ôn câu sai & bỏ trống** tạo lượt luyện tối đa 12 câu mỗi chương, không giới hạn giờ và có giải thích sau khi trả lời. Gợi ý và nút luyện lại dùng lần làm gần nhất trong tiến độ bền vững từng câu, độc lập với giới hạn 50 lượt lịch sử. Trả lời đúng ở lượt mới sẽ loại câu khỏi danh sách; câu đã đổi nội dung, lựa chọn hoặc đáp án không kế thừa lỗi cũ. Dữ liệu ôn tập thuộc trình duyệt hiện tại.

## Kiểm tra

`npm test` chạy kiểm tra ngân hàng gốc, mô hình nhiều môn, lõi nhập/xuất (`tests/unit/study-transfer-test.cjs`), lõi lý thuyết (`tests/unit/study-materials-test.cjs`), mô hình Trạm/Lộ trình (`tests/unit/study-station-test.cjs`), chuyển dữ liệu cũ, tiến độ bền vững, Hôm nay, lịch ôn, kế hoạch trước ngày thi, luyện câu đã lưu, bộ công cụ học tập, sao lưu v1/v2 và API local thật. Kiểm tra trình duyệt bổ sung bằng `node tests/browser/browser-check.cjs`, `node tests/browser/browser-management-check.cjs`, `node tests/browser/progress-backup-browser-check.cjs`, `node tests/browser/review-schedule-browser-check.cjs`, `node tests/browser/milestone-browser-check.cjs`, `node tests/browser/durable-views-browser-check.cjs`, `node tests/browser/explorer-learning-browser-check.cjs`, `node tests/browser/explorer-practice-browser-check.cjs`, `node tests/browser/study-toolkit-browser-check.cjs`, `node tests/browser/study-workspace-browser-check.cjs`, `node tests/browser/study-materials-browser-check.cjs` và `node tests/browser/study-station-browser-check.cjs` trong môi trường có Playwright/Chrome. Công cụ kiểm tra tiến độ, lịch ôn và milestone chạy cả bản mở tệp trực tiếp và máy chủ local với dữ liệu thử riêng; hỗ trợ `CHROME_PATH` và `PLAYWRIGHT_MODULE` để chỉ định môi trường. Bản ứng dụng không phụ thuộc các công cụ này. Kiểm tra milestone dùng thư mục tạm riêng và ghi ảnh 320/1440px, không dùng `data/` của người học.

`tests/browser/study-workspace-browser-check.cjs` kiểm tra các công cụ trong đúng màn hình, liên kết trực tiếp và tiêu điểm bàn phím, chuyển từ bộ sưu tập/phân tích sang thẻ ghi nhớ, ghi chú theo môn, in, sao lưu và hẹn giờ khi chuyển trang; dùng dữ liệu thử riêng ở cả chế độ mở tệp và máy chủ local.

`node tests/unit/study-mobile-test.cjs` kiểm tra bộ điều khiển Menu/Phiếu trả lời. `node tests/browser/study-mobile-browser-check.cjs` chạy kiểm tra giao diện di động bằng trình duyệt thật với dữ liệu thử riêng, gồm điều hướng, bàn phím, làm bài và bố cục màn hình nhỏ. Hai tệp kiểm tra này không phải thành phần cần cài để sử dụng ứng dụng.

`npm run test:portable` (hoặc `node tests/portable-test.cjs`) chạy kiểm tra gói portable riêng. Tạo lại gói bằng `npm run build:portable` sau khi thay đổi các tệp ứng dụng để cập nhật ZIP được tải trong Cài đặt.

Các kiểm tra gồm phân bổ câu theo chương, thời lượng tùy chỉnh, lịch sử không đổi sau khi sửa đáp án, nhập/xuất JSON, dữ liệu nhập sai, chống ghi đè giữa hai cửa sổ, tải/xóa tệp, bảo toàn dữ liệu lỗi và bố cục 320–1440px.

`npm run test:portable:browser` (hoặc `node tests/browser/portable-browser-check.cjs`) kiểm tra nút tải ZIP qua HTTP và nội dung tệp tải, Cài đặt ở 320–1440 px, cùng việc tạo/đọc/tải lại lý thuyết ngoại tuyến từ gói đã giải nén. Chạy `npm run build:portable` trước kiểm tra này.

`npm run test:transfer:browser` kiểm tra nhập/xuất và chia sẻ môn trên trình duyệt với dữ liệu thử riêng, ở chế độ mở tệp và máy chủ local, cùng các kích thước mobile/desktop.

`npm run test:batch:browser` kiểm tra lựa chọn qua phân trang/bộ lọc/môn, tìm kiếm trong nội dung/đáp án/lời giải/nguồn (kể cả không dấu), xem trước, chuyển/sao chép/sửa/xóa, thiếu câu cho đề, hủy xác nhận, lỗi lưu/thử lại và xung đột hai cửa sổ. Kiểm tra dùng dữ liệu tách biệt ở cả bản mở tệp và máy chủ local, bảo toàn bài dở/lịch sử/tiến độ, cùng giao diện sáng/thường và tối/chữ lớn ở 320–1440 px. `tests/unit/question-batch-test.cjs` được chạy cùng `npm test`.

`npm run test:search:browser` kiểm tra tìm kiếm toàn thư viện, lọc môn/chương/loại, phân trang, URL và Back/Forward, xem câu hỏi, lưu dấu nhớ, mở lý thuyết khác môn và luyện chương. Dữ liệu thử tách biệt ở cả bản mở tệp và máy chủ local; kiểm tra giữ nguyên bài dở/tiến độ, lỗi đầy bộ nhớ và nộp bài hết giờ khi hộp xem đang mở. Giao diện được kiểm tra ở 320–1440 px với chế độ sáng/thường và tối/chữ lớn, điều hướng bàn phím và độ tương phản chữ. Có thể chạy từng nhóm bằng `SEARCH_FOCUS` và `SEARCH_CHECK`; lõi tìm kiếm được chạy cùng `npm test`.

`npm run test:health:browser` kiểm tra sáu loại gợi ý biên soạn, số lượng độc lập, nhóm câu trùng, lý thuyết chung, bộ lọc/URL/phân trang, mở đúng câu/chương và xuất báo cáo tất cả các trang. Kiểm tra dùng dữ liệu tách biệt ở cả bản mở tệp và máy chủ local, gồm dữ liệu tiến độ lỗi, báo cáo cũ, nội dung có ký tự HTML, điều hướng bàn phím và giao diện sáng/thường/tối/chữ lớn ở 320–1440 px. `HEALTH_MODE`, `HEALTH_FOCUS` và `HEALTH_CHECK` cho phép chạy nhóm kiểm tra nhỏ khi sửa lỗi; lõi kiểm tra thư viện được chạy cùng `npm test`.
