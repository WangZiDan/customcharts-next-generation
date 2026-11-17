import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth.tsx";
import { NextWorkspace as Home } from "./next/NextWorkspace.tsx";
import { PortalHome, PortalShell, WorkspaceOnly } from "./pages/Portal.tsx";
import { ConfirmHost, ErrorBoundary, Spinner, Toaster, toast } from "./ui.tsx";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/editor.css";
import "./styles/experience.css";
import "./styles/workspace.css";
import "./styles/workspace-theme.css";
import { WorkspaceThemeProvider } from "./workspace/WorkspaceTheme.tsx";

// 没被接住的错误不要悄悄吞掉：提示出来，也方便排查
const reported = new Set<string>();
const report = (message: string) => {
  if (!message || reported.has(message) || /ResizeObserver loop/.test(message))
    return;
  reported.add(message);
  console.error("[customcharts]", message);
  toast(`页面出错了：${message}`, "error");
};
window.addEventListener("error", (e) => report(e.error?.message ?? e.message));
window.addEventListener("unhandledrejection", (e) =>
  report(e.reason?.message ?? String(e.reason)),
);

// 编辑器和查看页（连同图表库）在打开报表时才加载，登录页和工作区打开得更快
const Editor = lazy(() =>
  import("./editor/Editor.tsx").then((m) => ({ default: m.Editor })),
);
const Viewer = lazy(() =>
  import("./pages/Viewer.tsx").then((m) => ({ default: m.Viewer })),
);

const loading = (
  <div className="boot">
    <Spinner size={22} />
  </div>
);

function EditorOnly() {
  const { user } = useAuth();
  // 逐看板权限由服务端实时判定，避免缓存的 canDesign 阻挡刚获授权的账号。
  return user ? <Editor /> : <Navigate to="/" replace />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WorkspaceThemeProvider>
    <BrowserRouter>
      <AuthProvider>
        <ErrorBoundary label="页面">
          <Suspense fallback={loading}>
            <Routes>
              <Route path="/edit/:id" element={<EditorOnly />} />
              <Route path="/device-preview/:id" element={<Viewer devicePreview />} />
              <Route element={<PortalShell />}>
                <Route path="/" element={<PortalHome />} />
                <Route path="/view/:id" element={<Viewer />} />
                <Route
                  path="/workspace"
                  element={
                    <WorkspaceOnly>
                      <Home />
                    </WorkspaceOnly>
                  }
                />
              </Route>
              <Route
                path="/textile/:id"
                element={<Navigate to="/" replace />}
              />
              <Route
                path="/textile/:id/edit"
                element={<Navigate to="/" replace />}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
        <ConfirmHost />
      </AuthProvider>
      <Toaster />
    </BrowserRouter>
    </WorkspaceThemeProvider>
  </StrictMode>,
);
