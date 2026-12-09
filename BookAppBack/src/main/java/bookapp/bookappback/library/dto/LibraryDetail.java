package bookapp.bookappback.library.dto;

/** 가기 전에 확인할 수 있도록 정보나루 libSrch의 연락처·운영 정보를 그대로 전한다. 없는 항목은 null. */
public record LibraryDetail(String libCode, String libName, String tel, String homepage, String operatingTime, String closed) {
    public static LibraryDetail nameOnly(String libCode, String libName) {
        return new LibraryDetail(libCode, libName, null, null, null, null);
    }
}
