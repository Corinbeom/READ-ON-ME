package bookapp.bookappback.book.dto;

/** 책 상세에 보여 줄 예스24 도서 정보. 없는 항목은 null이고, link는 약관상 항상 함께 보여 준다. */
public record Yes24BookInfo(Integer pages, Double starScore, String introduction, String tableOfContents, String link) {}
