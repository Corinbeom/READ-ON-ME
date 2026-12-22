package bookapp.bookappback.book.dto;

/** 책 상세에 보여 줄 예스24 도서 정보. 없는 항목은 null이고, link는 약관상 항상 함께 보여 준다. */
public record Yes24BookInfo(Integer pages, Double starScore, String introduction, String tableOfContents, String link,
                            Covers covers) {

    /** 예스24는 등록되지 않은 이미지에도 주소를 주고 대체 그림을 보낸다. 실제로 있는지는 화면에서 확인한다. */
    public record Covers(String front, String side, String back) {}
}
