import { create } from "zustand";
import type { ChatMessage, ContextSource, UploadedImage } from "@/lib/shared/types";

interface ChatState {
  messages: ChatMessage[];
  inputValue: string;
  isChatLoading: boolean;
  isUploadLoading: boolean;
  uploadProgress: string;
  activeTab: "chat" | "upload";
  isDragOver: boolean;
  uploadedImages: UploadedImage[];
  contextSources: ContextSource[];
  contextProjectId: string | null;

  addMessage: (msg: ChatMessage) => void;
  updateLastAssistant: (content: string) => void;
  setInputValue: (val: string) => void;
  setChatLoading: (v: boolean) => void;
  setUploadLoading: (v: boolean) => void;
  setUploadProgress: (msg: string) => void;
  setActiveTab: (tab: "chat" | "upload") => void;
  setIsDragOver: (v: boolean) => void;
  addUploadedImage: (img: UploadedImage) => void;
  clearUploadedImages: () => void;
  addContextSource: (source: ContextSource) => void;
  removeContextSource: (id: string) => void;
  clearContextSources: () => void;
  clearMessages: () => void;
  resetChat: () => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  messages: [],
  inputValue: "",
  isChatLoading: false,
  isUploadLoading: false,
  uploadProgress: "",
  activeTab: "chat",
  isDragOver: false,
  uploadedImages: [],
  contextSources: [],
  contextProjectId: null,

  addMessage: (msg) =>
    set({ messages: [...get().messages, msg] }),

  updateLastAssistant: (content) =>
    set((s) => {
      const last = s.messages[s.messages.length - 1];
      if (!last || last.role !== "assistant") return {}; // no-op: 避免不必要的数组复制
      const msgs = [...s.messages];
      msgs[msgs.length - 1] = { ...last, content };
      return { messages: msgs };
    }),

  setInputValue: (inputValue) => set({ inputValue }),
  setChatLoading: (isChatLoading) => set({ isChatLoading }),
  setUploadLoading: (isUploadLoading) => set({ isUploadLoading }),
  setUploadProgress: (uploadProgress) => set({ uploadProgress }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setIsDragOver: (isDragOver) => set({ isDragOver }),
  addUploadedImage: (img) =>
    set({ uploadedImages: [...get().uploadedImages, img] }),
  clearUploadedImages: () => set({ uploadedImages: [] }),
  addContextSource: (source) => set((state) => ({
    contextSources: [...state.contextSources.filter((item) => item.id !== source.id), source].slice(-6),
  })),
  removeContextSource: (id) => set((state) => {
    const removed = state.contextSources.find(source => source.id === id);
    const contextSources = state.contextSources.filter(source => source.id !== id);
    return { contextSources, uploadedImages: removed?.type === "file" && !contextSources.some(source => source.name === removed.name)
      ? state.uploadedImages.filter(image => image.name !== removed.name) : state.uploadedImages };
  }),
  clearContextSources: () => set({ contextSources: [] }),
  clearMessages: () => set({ messages: [] }),
  resetChat: () =>
    set({
      messages: [],
      inputValue: "",
      isChatLoading: false,
      isUploadLoading: false,
      uploadProgress: "",
      activeTab: "chat",
      isDragOver: false,
      uploadedImages: [],
      contextSources: [],
      contextProjectId: null,
    }),
}));
