# Đóng góp cho Trạm ôn tập

Bạn có thể tải mã nguồn, fork, chỉnh sửa giao diện, bổ sung cách học hoặc phát triển bản tùy biến theo [giấy phép MIT](LICENSE). Giữ lại thông báo bản quyền và toàn văn giấy phép khi phân phối mã hoặc một phần đáng kể của mã; giữ các giấy phép riêng được liệt kê tại [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Lấy mã nguồn và chạy thử

Bạn có thể dùng Download ZIP trên GitHub hoặc clone kho mã:

```sh
git clone https://github.com/xuanloc11/tram-on-tap.git
cd tram-on-tap
```

Mở `dist/index.html` bằng trình duyệt để thử bản tĩnh. Muốn dùng máy chủ local và tệp đính kèm, cài Node.js 20 trở lên rồi chạy `npm start`, hoặc mở `start-local.cmd`; địa chỉ mặc định là `http://127.0.0.1:4173`. Ứng dụng không yêu cầu cài thêm thư viện npm để chạy. Xem [README](README.md) và [LOCAL-SERVER](docs/LOCAL-SERVER.md) cho dữ liệu, sao lưu và các giới hạn hiện có.

Nếu muốn gửi thay đổi về dự án, fork trên GitHub, tạo một nhánh mô tả tính năng trong bản fork, rồi mở pull request vào `main`. Nêu vấn đề, hành vi sau khi sửa, cách kiểm tra và ảnh mobile/desktop nếu có thay đổi giao diện.

## Vị trí cần chỉnh sửa

- `dist/`: mã JavaScript/CSS và giao diện chạy trực tiếp; hiện không có bước biên dịch frontend.
- `server.cjs`: máy chủ local tùy chọn và API lưu thư viện/tệp.
- `tests/unit/`: các kiểm tra lõi dữ liệu và API local bằng assertions Node.js, không chạy trình duyệt thật.
- `tests/browser/`: các luồng giao diện chạy trên trình duyệt thật bằng Playwright/Chrome.
- `tests/helpers/`: tiện ích xác định thư mục gốc và môi trường trình duyệt dùng chung cho các kiểm tra.
- `tests/portable-test.cjs`: kiểm tra riêng gói portable.
- `scripts/build-portable.cjs`: đóng gói bản portable; chỉ đưa các tài nguyên công khai và thông báo giấy phép đã cho phép vào ZIP.
- `scripts/run-tests.cjs`: chạy nhóm kiểm tra mặc định qua `npm test`.
- `docs/`: [hướng dẫn máy chủ local](docs/LOCAL-SERVER.md) và [schema tiến độ học tập](docs/LEARNING-STATE.md).

Giữ khả năng chạy bằng tệp và máy chủ local. Dùng cùng cấu trúc môn/chương/câu hỏi/lý thuyết hiện có; không đổi định dạng lưu hoặc ghi đè dữ liệu người học mà thiếu xử lý chuyển đổi và kiểm tra phù hợp. Giao diện cần dễ dùng từ màn hình 320 px đến desktop, có nhãn rõ ràng, thao tác bàn phím và phù hợp chế độ nền tối/chữ lớn của ứng dụng.

## Kiểm tra thay đổi

Chạy `npm test` cho các kiểm tra lõi và máy chủ. Khi thay đổi luồng nhập/xuất, chạy thêm `npm run test:transfer:browser`. Khi thay đổi nội dung gói phát hành hoặc tệp ứng dụng, chạy `npm run test:portable`; lệnh này tạo lại ZIP và kiểm tra nội dung bằng Python cùng trình duyệt. Có thể tạo riêng ZIP bằng `npm run build:portable`.

Các kiểm tra trình duyệt cần môi trường Playwright và Chrome/Chromium phù hợp; có thể dùng `PLAYWRIGHT_MODULE` và `CHROME_PATH` theo hướng dẫn kiểm thử trong README. Đây là công cụ phát triển, không phải điều kiện để người học mở bản portable. Dùng dữ liệu thử riêng; không đưa `data/`, `output/`, bản sao lưu, tệp người học hoặc khóa truy cập vào commit hay pull request.

## Đóng góp nội dung và quyền sử dụng

Chỉ gửi nội dung do bạn tạo hoặc có quyền đóng góp theo giấy phép phù hợp. Khi gửi mã nguồn, tài liệu hoặc nội dung gốc để hợp nhất vào kho này, bạn đồng ý cấp phép phần đóng góp đó theo MIT, trừ khi có thỏa thuận giấy phép riêng được ghi rõ. Bạn vẫn giữ bản quyền đối với phần mình tạo; không có yêu cầu chuyển nhượng bản quyền cho dự án.

Với thành phần bên thứ ba, ghi tác giả, nguồn, giấy phép và kèm các thông báo cần thiết. Với câu hỏi hoặc lý thuyết dựa trên tài liệu tham khảo, viết bằng lời của bạn và giữ nguồn đối chiếu; không đưa nguyên slide, sách hoặc đề có bản quyền vào kho khi chưa có quyền chia sẻ. Việc nhập một môn vào ứng dụng không tự cấp quyền công khai nội dung đó.

Không cần mở pull request để dùng riêng một bản tùy biến. Nếu muốn đóng góp lại, mô tả thay đổi gọn, tập trung và nêu rõ các kiểm tra đã chạy.
