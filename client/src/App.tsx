import LoadFileCsv from "@/components/loadFileCsv";
import ReprotShow from "@/components/ReportShow";
import PendingList from "./components/PendingList";
import PageBackGuard from "./components/PageBackGuard"
import RagChat from "./components/RgaAmazonChat"
import { Button, Drawer, Segmented, Switch, Tooltip } from "antd";
import { GlobalOutlined, MoonOutlined, RobotOutlined, SunOutlined } from "@ant-design/icons";
import type {
  CallbackParams,
  ReportItem,
  IReportSourceData,
} from "@/types/common";
import { ReportCalc } from "@/utils/calc";
import { useMemo, useState } from "react";
import { useI18n, useThemeMode, type Language } from "@/i18n";

function App() {
  const { language, setLanguage, t } = useI18n();
  const { themeMode, setThemeMode } = useThemeMode();
  const [reportList, setReportList] = useState<Array<ReportItem>>([]);
  const [pendingList, setPendingList] = useState<Array<ReportItem>>([]);
  const [ragChatOpen, setRagChatOpen] = useState(false);
  const [pendingRepairList, setPendingRepairList] = useState<Array<ReportItem>>(
    [],
  );

  // 原始数据计算总回款
  const [reportSourceData, setReportSourceData] = useState<IReportSourceData>({
    payment: "0",
    ads: "0",
    storage: "0",
  });

  const skuList = useMemo(() => {
    return reportList.map((item) => item.__sku);
  }, [reportList]);

  //sku 列表
  //

  function csvDataCallback(params: CallbackParams) {
    if (params.status === "error") {
      console.error(params.message);
      return;
    }
    const ReportCalcInstance = new ReportCalc({
      orderData: params.orderData,
      storageData: params.storageData,
    });

    ReportCalcInstance.init();
    if (params.adsData) {
      ReportCalcInstance.initCalcAds(params.adsData);
    }

    setReportList(ReportCalcInstance.getReportList());
    setPendingList(ReportCalcInstance.getPendingList());
    setReportSourceData(ReportCalcInstance.getSourceData());
  }

  function handlePendingRepairList(dataList: Array<ReportItem>) {
    setPendingRepairList(dataList);
  }

  return (
    <>
      <div className="app-page">
        <header className="app-header">
          <div>
            <h1>{t("亚马逊利润工作台")}</h1>
            <p>{t("导入月度报表，校验回款差异，并用 AI 辅助解读运营问题。")}</p>
          </div>
          <div className="app-actions">
            <Segmented
              size="middle"
              value={language}
              onChange={(value) => setLanguage(value as Language)}
              options={[
                {
                  label: (
                    <span className="app-segment-label">
                      <GlobalOutlined />
                      {t("中文")}
                    </span>
                  ),
                  value: "zh-CN",
                },
                {
                  label: t("English"),
                  value: "en-US",
                },
              ]}
            />
            <Tooltip title={t("主题")}>
              <Switch
                checked={themeMode === "dark"}
                checkedChildren={<MoonOutlined />}
                unCheckedChildren={<SunOutlined />}
                onChange={(checked) => setThemeMode(checked ? "dark" : "light")}
                aria-label={t("主题")}
              />
            </Tooltip>
            <Button
              type="primary"
              icon={<RobotOutlined />}
              onClick={() => setRagChatOpen(true)}
            >
              {t("AI 助手")}
            </Button>
          </div>
        </header>

        <Drawer
          title={t("AI 助手")}
          placement="right"
          width="min(92vw, 960px)"
          open={ragChatOpen}
          onClose={() => setRagChatOpen(false)}
          styles={{
            body: {
              padding: 0,
              overflow: "hidden",
            },
          }}
        >
          <RagChat />
        </Drawer>

        <main className="app-shell">
          <PageBackGuard />
          <LoadFileCsv callback={csvDataCallback} />
          <ReprotShow
            data={reportList}
            repairDataList={pendingRepairList}
            reportSourceData={reportSourceData}
            className=" mt-5"
          />
          <PendingList
            data={pendingList}
            skulist={skuList}
            callback={handlePendingRepairList}
            className=" mt-5"
          />
        </main>
      </div>
    </>
  );
}

export default App;
