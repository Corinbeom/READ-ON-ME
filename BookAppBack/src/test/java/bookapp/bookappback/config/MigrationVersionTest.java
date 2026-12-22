package bookapp.bookappback.config;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** 테스트와 개발 환경은 Flyway를 끄므로, 번호가 겹쳐도 운영에서 서버가 뜨지 않을 때까지 알 수 없다. */
class MigrationVersionTest {

    @Test
    void everyMigrationHasItsOwnVersion() throws Exception {
        var versions = Arrays.stream(new PathMatchingResourcePatternResolver().getResources("classpath:db/migration/V*__*.sql"))
                .map(file -> file.getFilename().split("__")[0]).toList();
        assertEquals(versions.stream().distinct().sorted().toList(), versions.stream().sorted().toList());
    }
}
