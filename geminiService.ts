
import { GoogleGenAI } from "@google/genai";

const CACHE_KEY = 'GEMINI_INSIGHTS_CACHE_V3';
const COOLDOWN_KEY = 'GEMINI_COOLDOWN_TS';
const CACHE_TTL = 30 * 60 * 1000; // 30분 캐시
const COOLDOWN_TTL = 60 * 1000;  // 429 에러 발생 시 1분간 차단

export const getAcademyInsights = async (data: any) => {
  try {
    const dataString = JSON.stringify(data);
    
    // 1. 쿨다운 확인 (과도한 요청 방지)
    const cooldownTs = localStorage.getItem(COOLDOWN_KEY);
    if (cooldownTs && Date.now() - Number(cooldownTs) < COOLDOWN_TTL) {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) return JSON.parse(cached).insights;
      return "AI 분석이 잠시 중단되었습니다. 잠시 후 다시 시도해 주세요.";
    }

    // 2. 캐시 확인
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      const { timestamp, insights, lastData } = JSON.parse(cached);
      if (Date.now() - timestamp < CACHE_TTL && lastData === dataString) {
        return insights;
      }
    }

    // Create a new GoogleGenAI instance right before making an API call to ensure it uses the most up-to-date API key.
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

    // 3. API 호출
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: ` 학원 데이터를 분석해 비즈니스 인사이트를 3문장 이내로 제공해줘. 데이터: ${dataString}. 한국어로 답변해줘.`,
    });

    // Access response.text directly (it is a property, not a method).
    const result = response.text;

    // 4. 성공 시 저장
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      timestamp: Date.now(),
      insights: result,
      lastData: dataString
    }));
    localStorage.removeItem(COOLDOWN_KEY);

    return result;
  } catch (error: any) {
    // Robust 429/Quota error detection including nested error objects
    const isQuotaError = 
      error?.message?.includes('429') || 
      error?.status === 429 || 
      error?.message?.includes('RESOURCE_EXHAUSTED') ||
      error?.error?.code === 429 ||
      error?.error?.status === 'RESOURCE_EXHAUSTED';

    if (isQuotaError) {
      console.warn("Gemini Quota Exceeded (429). Using cached/fallback data.");
      localStorage.setItem(COOLDOWN_KEY, Date.now().toString());
      
      // 기존 캐시가 있다면 그거라도 보여줌
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) return JSON.parse(cached).insights;
      
      return "현재 API 사용량이 많아 분석이 지연되고 있습니다.";
    }
    
    console.error("Gemini API Error:", error);
    return "실시간 분석 결과를 준비 중입니다.";
  }
};
