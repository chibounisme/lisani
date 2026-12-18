import type { PreparedScene, Scene } from "../conversation/api";
import { personal, preparedScenarios } from "../conversation/scenes";
import type { Language } from "./messages";

const exercises: Record<
  (typeof preparedScenarios)[number]["id"],
  { title: string; scene: PreparedScene }
> = {
  introduction: {
    title: "مكالمتك الأولى",
    scene: {
      situation: "هذه محادثتك الأولى في لساني.",
      listener: "شريك ودود للتدريب في لساني",
      goal: "عرّف بنفسك واشرح لماذا تريد استخدام لساني.",
    },
  },
  "drill-call": {
    title: "مكالمة تدريبية",
    scene: {
      situation:
        "لن تتمكن من حضور موعد الثلاثاء. لدى طبيب الأسنان وقت شاغر صباح الخميس أو بعد ظهر الجمعة.",
      listener: "موظف الاستقبال في عيادة الأسنان",
      goal: "غيّر موعدك وأكّد الوقت الجديد.",
    },
  },
  interview: {
    title: "مقابلة عمل",
    scene: {
      situation: "يسألك مسؤول التوظيف عن مشروع عملت عليه ضمن فريق.",
      listener: "مسؤول التوظيف",
      goal: "وضّح دورك في المشروع وما تغيّر بفضل عملك.",
    },
  },
  boundary: {
    title: "رفض طلب صديق",
    scene: {
      situation:
        "يحتاج صديق إلى مساعدتك في الانتقال إلى منزل جديد في عطلة نهاية الأسبوع، ولديك خطط مسبقة.",
      listener: "صديق",
      goal: "اعتذر عن مساعدة صديقك في الانتقال.",
    },
  },
};

export function sceneTitle(language: Language, id: string) {
  const exercise = preparedScenarios.find((item) => item.id === id);
  if (!exercise) return language === "ar" ? "تدريب جديد" : personal.title;
  return language === "ar" ? exercises[exercise.id].title : exercise.title;
}

// Only prepared scenes have a listener and goal. Never translate a speaker's own draft.
const translated = new Map<string, PreparedScene>();
for (const { id, scene } of preparedScenarios) translated.set(scene.situation, exercises[id].scene);
export function arabicScene(scene: PreparedScene): PreparedScene;
export function arabicScene(scene: Scene): Scene;
export function arabicScene(scene: Scene) {
  return "listener" in scene ? (translated.get(scene.situation) ?? scene) : scene;
}
