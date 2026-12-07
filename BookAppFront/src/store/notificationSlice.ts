import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { notificationApi } from '../services/api';
import { Notification } from '../types/notification';
import type { NotificationToast } from '../utils/notificationToast';

interface NotificationState {
  items: Notification[];
  listStatus: 'idle' | 'loading' | 'ready' | 'failed';
  requestId?: string;
  unreadCount: number;
  aiSearchStreamReady: boolean;
  aiSearchCompletions: { id: string; receivedAt: number }[];
  toast: NotificationToast | null;
  toastedIds: number[];
}

const initialState: NotificationState = {
  items: [],
  listStatus: 'idle',
  unreadCount: 0,
  aiSearchStreamReady: false,
  aiSearchCompletions: [],
  toast: null,
  toastedIds: [],
};

export const fetchNotifications = createAsyncThunk(
  'notifications/fetchAll',
  async (_, { rejectWithValue }) => {
    try {
      const response = await notificationApi.getNotifications({ handleErrorLocally: true });
      return response.data.data as Notification[];
    } catch (error: any) {
      return rejectWithValue(error.response?.data ?? '알림 조회 실패');
    }
  }
);

export const markNotificationAsRead = createAsyncThunk(
  'notifications/markRead',
  async (notificationId: number, { rejectWithValue }) => {
    try {
      await notificationApi.markAsRead(notificationId);
      return notificationId;
    } catch (error: any) {
      return rejectWithValue(error.response?.data ?? '알림 읽음 처리 실패');
    }
  }
);

export const markAllNotificationsAsRead = createAsyncThunk(
  'notifications/markAllRead',
  async (_, { rejectWithValue }) => {
    try {
      await notificationApi.markAllAsRead();
    } catch (error: any) {
      return rejectWithValue(error.response?.data ?? '전체 읽음 처리 실패');
    }
  }
);

const notificationSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    addNotification: (state, action: PayloadAction<Notification>) => {
      state.items = [action.payload, ...state.items];
      state.unreadCount += 1;
    },
    setNotifications: (state, action: PayloadAction<Notification[]>) => {
      state.items = action.payload;
      state.unreadCount = action.payload.filter((notification) => !notification.read).length;
    },
    setAiSearchStreamReady: (state, action: PayloadAction<boolean>) => {
      state.aiSearchStreamReady = action.payload;
    },
    recordAiSearchCompletion: (state, action: PayloadAction<{ id: string; receivedAt: number }>) => {
      if (!state.aiSearchCompletions.some(event => event.id === action.payload.id)) {
        state.aiSearchCompletions = [action.payload, ...state.aiSearchCompletions].slice(0, 20);
      }
    },
    clearAiSearchCompletions: (state) => {
      state.aiSearchCompletions = [];
    },
    // 같은 알림이 SSE와 서비스워커 두 길로 와도 토스트는 한 번만 띄운다.
    showToast: (state, action: PayloadAction<NotificationToast>) => {
      if (state.toastedIds.includes(action.payload.id)) return;
      state.toast = action.payload;
      state.toastedIds = [action.payload.id, ...state.toastedIds].slice(0, 20);
    },
    dismissToast: (state, action: PayloadAction<number>) => {
      if (state.toast?.id === action.payload) state.toast = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchNotifications.pending, (state, action) => {
        state.listStatus = 'loading';
        state.requestId = action.meta.requestId;
      })
      .addCase(fetchNotifications.fulfilled, (state, action) => {
        if (state.requestId !== action.meta.requestId) return;
        state.requestId = undefined;
        state.listStatus = 'ready';
        state.items = action.payload;
        state.unreadCount = action.payload.filter((notification) => !notification.read).length;
      })
      .addCase(fetchNotifications.rejected, (state, action) => {
        if (state.requestId !== action.meta.requestId) return;
        state.requestId = undefined;
        state.listStatus = 'failed';
      })
      .addCase(markNotificationAsRead.fulfilled, (state, action) => {
        state.items = state.items.map((notification) =>
          notification.id === action.payload ? { ...notification, read: true } : notification
        );
        state.unreadCount = state.items.filter((notification) => !notification.read).length;
      })
      .addCase(markAllNotificationsAsRead.fulfilled, (state) => {
        state.items = state.items.map((notification) => ({ ...notification, read: true }));
        state.unreadCount = 0;
      })
      .addCase('auth/logout', () => initialState);
  },
});

export const {
  addNotification, setNotifications, setAiSearchStreamReady, recordAiSearchCompletion, clearAiSearchCompletions,
  showToast, dismissToast,
} = notificationSlice.actions;
export default notificationSlice.reducer;
