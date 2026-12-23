package bookapp.bookappback.book.controller;

import bookapp.bookappback.book.dto.Yes24Bestsellers;
import bookapp.bookappback.book.dto.Yes24BookInfo;
import bookapp.bookappback.book.service.Yes24BestsellerService;
import bookapp.bookappback.book.service.Yes24BookService;
import bookapp.bookappback.common.dto.ApiResponse;
import bookapp.bookappback.common.exception.LibraryExceptions;
import bookapp.bookappback.library.service.LibraryLookupService;
import io.swagger.v3.oas.annotations.Operation;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

@RestController
@RequiredArgsConstructor
public class Yes24BookController {

    private final Yes24BookService yes24Books;
    private final Yes24BestsellerService yes24Bestsellers;

    @GetMapping("/api/books/bestsellers")
    @Operation(summary = "예스24 베스트셀러", description = "소설/시/희곡 상위 10권. 가져오지 못하면 data가 null이다.")
    public Mono<ResponseEntity<ApiResponse<Yes24Bestsellers>>> bestsellers() {
        return yes24Bestsellers.find()
                .map(found -> ResponseEntity.ok(new ApiResponse<>(true, "예스24 베스트셀러", found.orElse(null))));
    }

    @GetMapping("/api/books/{isbn13}/yes24")
    @Operation(summary = "예스24 도서 정보", description = "쪽수·별점·소개·목차. 없거나 가져오지 못하면 data가 null이다.")
    public Mono<ResponseEntity<ApiResponse<Yes24BookInfo>>> book(@PathVariable String isbn13) {
        if (!LibraryLookupService.isIsbn13(isbn13)) return Mono.error(new LibraryExceptions.InvalidIsbnException());
        return yes24Books.find(isbn13)
                .map(found -> ResponseEntity.ok(new ApiResponse<>(true, "예스24 도서 정보", found.orElse(null))));
    }
}
