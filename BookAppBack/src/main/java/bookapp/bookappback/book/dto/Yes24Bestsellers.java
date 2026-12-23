package bookapp.bookappback.book.dto;

import java.util.List;

/** 홈에 보여 줄 예스24 베스트셀러. asOf는 순위를 받아 온 한국 날짜(yyyy-MM-dd)다. */
public record Yes24Bestsellers(String asOf, List<Entry> books) {

    public record Entry(int rank, String isbn13, String title, String author, String cover, String link) {}
}
