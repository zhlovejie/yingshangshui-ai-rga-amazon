/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ConfigProvider, theme as antdTheme } from "antd";
import zhCN from "antd/locale/zh_CN";
import enUS from "antd/locale/en_US";

export type Language = "zh-CN" | "en-US";
export type ThemeMode = "light" | "dark";

type TranslationValues = Record<string, string | number>;

interface AppPreferences {
  language: Language;
  themeMode: ThemeMode;
  setLanguage: (language: Language) => void;
  setThemeMode: (themeMode: ThemeMode) => void;
  t: (key: string, values?: TranslationValues) => string;
}

const LANGUAGE_STORAGE_KEY = "app_language";
const THEME_STORAGE_KEY = "app_theme";

const en: Record<string, string> = {
  "亚马逊利润工作台": "Amazon Profit Workbench",
  "导入月度报表，校验回款差异，并用 AI 辅助解读运营问题。":
    "Import monthly reports, verify payout gaps, and use AI to answer operations questions.",
  "AI 助手": "AI Assistant",
  "语言": "Language",
  "主题": "Theme",
  "中文": "中文",
  "English": "English",
  "亮色": "Light",
  "暗色": "Dark",
  "当前 Vercel 域名": "current Vercel domain",

  "处理中...": "Processing...",
  "广告报表处理中...": "Processing ad report...",
  "请上传销售报表": "Please upload a sales report",
  "请上传仓储报表": "Please upload a storage report",
  "【销售报表】格式错误，请检查": "Sales report format is invalid. Please check it.",
  "【仓储报表】格式错误，请检查": "Storage report format is invalid. Please check it.",
  "隐藏导入区": "Hide import panel",
  "显示导入区": "Show import panel",
  "上传销售报表": "Upload sales report",
  "上传仓储报表": "Upload storage report",
  "上传广告报表": "Upload ad report",
  "销售报表": "Sales report",
  "仓储报表": "Storage report",
  "广告报表": "Ad report",
  "清除": "Clear",
  "开始统计": "Start analysis",

  "总销售额": "Total sales",
  "总回款": "Total payout",
  "汇率": "Exchange rate",
  "平均毛利率": "Avg. gross margin",
  "本月合计": "Monthly total",
  "实收金额": "Net received",
  "{count} 个 SKU": "{count} SKUs",

  "保存": "Save",
  "取消": "Cancel",
  "编辑": "Edit",
  "名称": "Name",
  "销量": "Units",
  "销售额": "Sales",
  "佣金": "Commission",
  "FBA配送费": "FBA fee",
  "其他": "Other",
  "退款": "Refund",
  "退款数量": "Refund qty",
  "退货率": "Return rate",
  "清算": "Adjustment",
  "基础广告费": "Base ad spend",
  "基础广告费其它": "Other ad spend",
  "秒杀费": "Deal fee",
  "(新)优惠券绩效费": "Coupon performance fee",
  "(新)优惠券参与费": "Coupon participation fee",
  "(旧)优惠券": "Legacy coupon fee",
  "广告占比": "Ad ratio",
  "仓储费": "Storage fee",
  "存储费": "Storage fee",
  "FBA移除订单-弃置费": "FBA removal disposal fee",
  "FBA移除订单：弃置费": "FBA removal disposal fee",
  "FBA交易费用": "FBA transaction fee",
  "清货": "Liquidations",
  "订单退款撤销": "Order retrocharge",
  "入库配置费": "Inbound placement fee",
  "其它计算列": "Other calculated field",
  "回款($)": "Payout ($)",
  "进价(RMB)": "Purchase price (RMB)",
  "重量(g)": "Weight (g)",
  "国内物流(RMB)": "Domestic shipping (RMB)",
  "海运报价(RMB)": "Ocean freight quote (RMB)",
  "海运费(RMB)": "Ocean freight (RMB)",
  "单个成本(RMB)": "Unit cost (RMB)",
  "单个成本($)": "Unit cost ($)",
  "成本(RMB)": "Cost (RMB)",
  "成本($)": "Cost ($)",
  "毛利润($)": "Gross profit ($)",
  "毛利润(RMB)": "Gross profit (RMB)",
  "毛利率": "Gross margin",
  "点击快速跳转到列": "Jump to column",
  "配置显示列名": "Configure visible columns",
  "复制表格数据": "Copy table data",
  "汇总统计": "Summary",
  "点击查看分类产品毛利润统计": "View category gross profit",
  "分类产品毛利润统计": "Category gross profit",
  "产品类别": "Category",
  "已复制": "Copied",
  "复制": "Copy",
  "复制失败，请手动复制": "Copy failed. Please copy manually.",
  "操作提示": "Confirm navigation",
  "确定要返回上一页吗？未保存内容将会丢失":
    "Go back to the previous page? Unsaved content will be lost.",
  "确定返回": "Go back",

  "序号": "No.",
  "状态": "Status",
  "操作": "Action",
  "待处理": "Pending",
  "已完成": "Done",
  "处理": "Process",
  "选择sku": "Select SKU",
  "选择分配列": "Select target column",
  "提示": "Notice",
  "数据校验不通过，存在未选择的sku和属性分配":
    "Validation failed. Some rows are missing SKU or target column selection.",
  "知道了": "OK",
  "已全部处理完成": "All pending rows are processed",
  "待处理数据 ": "Pending rows ",
  "需要补充 SKU 后方可处理": "Need SKU and target column before processing",
  "一键处理": "Process all",

  "对话列表": "Conversations",
  "新建": "New",
  "新建对话": "New conversation",
  "新对话": "New chat",
  "重命名": "Rename",
  "删除": "Delete",
  "复制回答": "Copy answer",
  "你": "You",
  "发送消息开始对话": "Send a message to start",
  "输入问题，Enter 发送，Shift+Enter 换行…":
    "Ask a question, Enter to send, Shift+Enter for a new line...",
  "发送": "Send",
  "请求失败: {status}": "Request failed: {status}",
  "错误：": "Error: ",
  "连接失败：请确认服务运行在 `{url}`":
    "Connection failed. Please confirm the service is running at `{url}`",

  "【回款差额 ${threshold} 预警】: 原始报表数据【{source}】 系统计算【{computed}】 差额：【{diff}】":
    "[Payout gap ${threshold} warning]: source report {source}, system {computed}, gap {diff}",
  "【广告差额 ${threshold} 预警】: 原始报表数据【{source}】 系统计算【{computed}】 差额：【{diff}】":
    "[Ad spend gap ${threshold} warning]: source report {source}, system {computed}, gap {diff}",
  "【仓储差额 ${threshold} 预警】: 原始报表数据【{source}】 系统计算【{computed}】 差额：【{diff}】":
    "[Storage fee gap ${threshold} warning]: source report {source}, system {computed}, gap {diff}",
};

const AppPreferencesContext = createContext<AppPreferences | null>(null);

function getInitialLanguage(): Language {
  const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
  if (stored === "zh-CN" || stored === "en-US") return stored;
  return navigator.language.toLowerCase().startsWith("zh") ? "zh-CN" : "en-US";
}

function getInitialTheme(): ThemeMode {
  const stored = localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function interpolate(template: string, values?: TranslationValues) {
  if (!values) return template;
  return Object.entries(values).reduce(
    (result, [key, value]) => result.replaceAll(`{${key}}`, String(value)),
    template,
  );
}

export function AppPreferencesProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(getInitialLanguage);
  const [themeMode, setThemeModeState] = useState<ThemeMode>(getInitialTheme);

  useEffect(() => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    document.documentElement.dataset.theme = themeMode;
    document.documentElement.style.colorScheme = themeMode;
  }, [themeMode]);

  const t = useCallback(
    (key: string, values?: TranslationValues) => {
      const template = language === "en-US" ? en[key] ?? key : key;
      return interpolate(template, values);
    },
    [language],
  );

  const value = useMemo<AppPreferences>(
    () => ({
      language,
      themeMode,
      setLanguage: setLanguageState,
      setThemeMode: setThemeModeState,
      t,
    }),
    [language, themeMode, t],
  );

  return (
    <AppPreferencesContext.Provider value={value}>
      <ConfigProvider
        locale={language === "zh-CN" ? zhCN : enUS}
        theme={{
          algorithm:
            themeMode === "dark"
              ? antdTheme.darkAlgorithm
              : antdTheme.defaultAlgorithm,
          token: {
            colorPrimary: "#2563eb",
            borderRadius: 8,
            fontFamily:
              "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
          },
        }}
      >
        {children}
      </ConfigProvider>
    </AppPreferencesContext.Provider>
  );
}

export function useAppPreferences() {
  const context = useContext(AppPreferencesContext);
  if (!context) {
    throw new Error("useAppPreferences must be used inside AppPreferencesProvider");
  }
  return context;
}

export function useI18n() {
  const { language, setLanguage, t } = useAppPreferences();
  return { language, setLanguage, t };
}

export function useThemeMode() {
  const { themeMode, setThemeMode } = useAppPreferences();
  return { themeMode, setThemeMode };
}
