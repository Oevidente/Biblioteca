/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense } from "react";
import { HashRouter, Routes, Route } from "react-router-dom";
import { MotionConfig } from "motion/react";
import { AuthProvider } from "./contexts/AuthContext";
import { LanguageProvider } from "./contexts/LanguageContext";
import { Layout } from "./components/Layout";
import { Home } from "./pages/Home";

const Reader = lazy(() =>
  import("./pages/Reader").then((m) => ({ default: m.Reader }))
);
const Admin = lazy(() =>
  import("./pages/Admin").then((m) => ({ default: m.Admin }))
);
const Writer = lazy(() =>
  import("./pages/Writer").then((m) => ({ default: m.Writer }))
);
const ProfilePage = lazy(() =>
  import("./pages/Profile").then((m) => ({ default: m.ProfilePage }))
);
const Community = lazy(() =>
  import("./pages/Community").then((m) => ({ default: m.Community }))
);

function RouteFallback() {
  return (
    <div className="min-h-[50vh] flex items-center justify-center py-20" role="status" aria-live="polite">
      <div className="w-7 h-7 border-2 border-current border-t-transparent rounded-full animate-spin opacity-40" />
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <LanguageProvider>
        <AuthProvider>
          <HashRouter>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<Layout />}>
                  <Route index element={<Home />} />
                  <Route path="story/:id" element={<Reader />} />
                  <Route path="admin" element={<Admin />} />
                  <Route path="writer/:id" element={<Writer />} />
                  <Route path="profile" element={<ProfilePage />} />
                  <Route path="community" element={<Community />} />
                  <Route path="user/:usernameParam" element={<ProfilePage />} />
                  <Route path="profile/:uidParam" element={<ProfilePage />} />
                </Route>
              </Routes>
            </Suspense>
          </HashRouter>
        </AuthProvider>
      </LanguageProvider>
    </MotionConfig>
  );
}
