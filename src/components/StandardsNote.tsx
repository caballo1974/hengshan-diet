import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';

interface StandardsNoteProps {
  defaultOpen?: boolean;
}

const REFERENCE_GUIDELINES = [
  {
    org: '中国营养学会',
    title: '《中国居民膳食指南（2022）》',
    note: '日常平衡膳食结构、全谷物与蔬果搭配原则',
  },
  {
    org: '国家卫生健康委员会',
    title: '《成人高尿酸血症与痛风食养指南（2024年版）》',
    note: '低嘌呤食物分类、避开内脏/贝类/浓肉汤与限酒控果糖',
  },
  {
    org: '国家卫生健康委员会',
    title: '《成人高脂血症食养指南（2023年版）》',
    note: '控制饱和脂肪与反式脂肪酸、增加可溶性膳食纤维',
  },
  {
    org: '国家卫生健康委员会',
    title: '《成人糖尿病食养指南（2023年版）》',
    note: '低 GI 主食替换、控添加糖与进餐顺序建议',
  },
  {
    org: '国家卫生健康委员会',
    title: '《成人高血压食养指南（2023年版）》',
    note: '低钠控盐、减少腌腊卤味并适量增加高钾蔬果',
  },
];

export function StandardsNote({ defaultOpen = false }: StandardsNoteProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="rounded-xl border border-border-hairline bg-surface p-4 sm:p-5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <span className="inline-flex items-center gap-2 text-sm font-medium text-ink">
          <BookOpen className="h-4 w-4 text-domain" aria-hidden="true" />
          评分规则依据与参考标准说明
        </span>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="mt-3 space-y-3 border-t border-border-hairline pt-3 text-xs leading-relaxed text-ink-secondary">
          <div>
            <div className="font-medium text-ink">参考食养指南</div>
            <ul className="mt-1.5 space-y-1.5">
              {REFERENCE_GUIDELINES.map((g) => (
                <li key={g.title}>
                  <span className="font-medium text-ink">{g.title}</span>
                  <span className="text-ink-muted">（{g.org}）</span>：{g.note}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border border-border-hairline bg-canvas p-3">
            <div className="font-medium text-ink">判定机制与使用边界</div>
            <p className="mt-1">
              1. 体检指标判定<strong>优先采用体检报告原件自带的参考区间</strong>；若报告未标注，则采用内置的通用成人参考区间（不同医院试剂标准可能略有差异）。
            </p>
            <p className="mt-1">
              2. 当前菜品红绿灯采用<strong>基于上述指南原则的定性规则与菜名/做法关键词匹配</strong>，尚未对隐形油、盐、糖或单份克重做定量称重计算，请结合实际烹调判断。
            </p>
            <p className="mt-1">
              3. 本应用仅作日常选餐与饮食管理参考，<strong>不能替代临床医生面诊或个体化营养处方</strong>；痛风急性期、肾功能不全或正在服药人群请严格遵医嘱。
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
