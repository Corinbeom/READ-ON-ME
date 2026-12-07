package bookapp.bookappback.library;

import bookapp.bookappback.library.entity.LibraryWatch;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.*;

class LibraryWatchRecordTest {
    static final LocalDate DAY = LocalDate.of(2026, 12, 7);

    private static LibraryWatch fresh() throws Exception {
        var constructor = LibraryWatch.class.getDeclaredConstructor();
        constructor.setAccessible(true);
        return constructor.newInstance();
    }

    private static boolean on(LibraryWatch watch, boolean available, int day) {
        return watch.record(available, DAY.plusDays(day), DAY.plusDays(day).atTime(8, 0));
    }

    @Test
    void falseThenTrueNotifiesOnce() throws Exception {
        var watch = fresh();
        assertFalse(on(watch, false, 0));
        assertTrue(on(watch, true, 1));
        assertEquals(DAY.plusDays(1).atTime(8, 0), watch.getNotifiedAt());
    }

    @Test
    void aFirstCheckThatIsAlreadyAvailableDoesNotNotify() throws Exception {
        var watch = fresh();
        assertFalse(on(watch, true, 0));
        assertEquals(Boolean.TRUE, watch.getLastAvailable());
    }

    @Test
    void stayingAvailableDoesNotNotifyAgain() throws Exception {
        var watch = fresh();
        on(watch, false, 0);
        assertTrue(on(watch, true, 1));
        assertFalse(on(watch, true, 2));
    }

    @Test
    void goingBackOnLoanRearmsTheNextNotification() throws Exception {
        var watch = fresh();
        on(watch, false, 0);
        assertTrue(on(watch, true, 1));
        assertFalse(on(watch, false, 2));
        assertTrue(on(watch, true, 3));
        assertEquals(DAY.plusDays(3), watch.getLastCheckedOn());
    }
}
