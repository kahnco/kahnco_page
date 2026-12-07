import { signOut } from "firebase/auth";
import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { auth } from "./firebase";

/** 묻지 않고 바로 로그아웃하고 로그인 화면으로 돌아간다. */
export function useSignOut(): () => void {
  const navigate = useNavigate();
  return useCallback(() => {
    void signOut(auth).finally(() => {
      navigate("/", { replace: true, state: { out: true } });
    });
  }, [navigate]);
}
