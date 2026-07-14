import { useRef, useState } from "react";
import Papa from "papaparse";
import numbro from "numbro";
import { CURRENCY_FORMATTER_OBJECT } from "@/types/common";
// import { loadOrderByMock, loadStorageByMock } from "@/mockdata/test";
import { Button, message, Spin, Tag } from "antd";
// import { CloseOutlined } from "@ant-design/icons";
import { getAdsFromCache } from "@/utils/common";
import { useI18n } from "@/i18n";
import type {
  CallbackParams,
  RawOrderRow,
  RawStorageRow,
  ReportFileType,
  ResultAdvertisingBillData,
} from "@/types/common";
import { cn } from "@/utils/classnames";
type LoadFileCsvProps = {
  callback: (params: CallbackParams) => void;
};

type CsvReportFileType = Exclude<ReportFileType, "ads">;
type ParsedCsvRow<T extends CsvReportFileType> = T extends "order"
  ? RawOrderRow
  : RawStorageRow;

/**
 * 上传文件，返回解析csv数据
 * @param param0
 * @returns
 */
function LoadFileCsv({ callback }: LoadFileCsvProps) {
  const { t } = useI18n();
  // const IS_TEST_MODEL = true;
  const [showPanel, setShowPanel] = useState(true);
  const [spinning, setSpinning] = useState(false);
  const [spinningDescription, setSpinningDescription] = useState(t("处理中..."));

  const [selectedOrderFile, setSelectedOrderFile] = useState<File | null>(null);
  const [selectedStorageFile, setSelectedStorageFile] = useState<File | null>(
    null,
  );
  const [selectedAdsFile, setSelectedAdsFile] = useState<File | null>(null);
  const fileInputOrderRef = useRef<HTMLInputElement>(null);
  const fileInputStorageRef = useRef<HTMLInputElement>(null);
  const fileInputAdsRef = useRef<HTMLInputElement>(null);

  const [fileInputOrderName, setFileInputOrderName] = useState<string | null>(
    null,
  );
  const [fileInputStorageName, setFileInputStorageName] = useState<
    string | null
  >(null);
  const [fileInputAdsName, setFileInputAdsName] = useState<string | null>(null);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const elementName = event.target.name;
    const files = event.target.files;

    if (files && files.length > 0) {
      const file = files[0];
      switch (elementName) {
        case "orderfile":
          setSelectedOrderFile(file);
          setFileInputOrderName(file.name);
          break;
        case "storagefile":
          setSelectedStorageFile(file);
          setFileInputStorageName(file.name);
          break;
        case "adsfile":
          setSelectedAdsFile(file);
          setFileInputAdsName(file.name);
          break;
        default:
          break;
      }
    }

    setTimeout(function () {
      event.target.value = "";
    }, 200);
  }
  function handleFileRemove(type: ReportFileType) {
    if (type === "order") {
      setSelectedOrderFile(null);
      setFileInputOrderName(null);
      return;
    }
    if (type === "storage") {
      setSelectedStorageFile(null);
      setFileInputStorageName(null);
      return;
    }
    if (type === "ads") {
      setSelectedAdsFile(null);
      setFileInputAdsName(null);
      return;
    }
  }

  // 封装成一个通用的解析函数
  function parseCsvWithDynamicHeader<T extends CsvReportFileType>(
    file: File | string,
    type: T,
  ): Promise<Array<ParsedCsvRow<T>>> {
    return new Promise((resolve, reject) => {
      // 1. 第一步：探测表头位置 (使用 preview 模式只读前 20 行)
      Papa.parse(file, {
        preview: 20,
        complete: (results) => {
          // for order check :
          const type_order_header_check_list = [
            "date/time",
            "settlement id",
            "type",
            "order id",
            "sku",
          ];

          const type_storage_header_check_list = [
            "asin",
            "fnsku",
            "product_name",
          ];

          const header_check_list =
            type === "order"
              ? type_order_header_check_list
              : type_storage_header_check_list;

          const rows = results.data;
          // 关键点：寻找包含 "date/time" 的那一行索引
          const headerIndex = rows.findIndex((row) => {
            const cells = Array.isArray(row) ? row.map(String) : [];
            return header_check_list.every((cell) =>
              cells.includes(String(cell).trim().toLowerCase()),
            );
          });
          if (headerIndex === -1) {
            reject(
              new Error(
                type === "order"
                  ? t("【销售报表】格式错误，请检查")
                  : t("【仓储报表】格式错误，请检查"),
              ),
            );
            return;
          }

          // 如果没找到，默认从第 0 行开始
          const skipRows = headerIndex === -1 ? 0 : headerIndex;

          // 2. 第二步：执行正式解析
          Papa.parse(file, {
            skipEmptyLines: true,
            header: true,
            // 动态跳过说明文字
            beforeFirstChunk: (chunk) => {
              if (skipRows === 0) return chunk;
              let lines = chunk.split(/\r\n|\r|\n/);
              lines.splice(0, skipRows);
              return lines.join("\n");
            },
            transform: function (value, column) {
              // --- 保持你原有的货币转换逻辑 ---
              const column_list = CURRENCY_FORMATTER_OBJECT[type];
              if (Array.isArray(column_list) && column_list.length > 0) {
                const column_str = String(column).trim();
                if ((column_list as readonly string[]).includes(column_str)) {
                  return String(numbro.unformat(value));
                }
              }
              return value;
            },
            complete: ({ data }) => {
              console.log(`成功定位表头（第 ${skipRows + 1} 行），解析完成。`);
              resolve(data as Array<ParsedCsvRow<T>>);
            },
            error: (err) => reject(err),
          });
        },
      });
    });
  }

  async function initFilesData() {
    // if (IS_TEST_MODEL) {
    //   const orderData = await parseFile(await loadOrderByMock(),'order');
    //   const storageData = await parseFile(await loadStorageByMock(),'storage');
    //   // console.log(orderData);
    //   // console.log(storageData);

    //   callback({
    //     status: "ok",
    //     orderData,
    //     storageData,
    //   });

    //   return;
    // }

    if (!selectedOrderFile) {
      message.warning(t("请上传销售报表"));
      return;
    }
    if (!selectedStorageFile) {
      message.warning(t("请上传仓储报表"));
      return;
    }

    // if (!selectedAdsFile){
    //   alert("请上传广告pdf");
    //   return
    // }
    try {
      if (selectedAdsFile) {
        setSpinning(true);
        setSpinningDescription(t("广告报表处理中..."));
      }
      const adsData: ResultAdvertisingBillData | Record<string, never> = selectedAdsFile
        ? await getAdsFromCache(selectedAdsFile)
        : {};

      setSpinning(false);
      setSpinningDescription("");
      const orderData = await parseCsvWithDynamicHeader(
        selectedOrderFile,
        "order",
      );
      const storageData = await parseCsvWithDynamicHeader(
        selectedStorageFile,
        "storage",
      );
      // console.log(orderData);
      // console.log(storageData);

      callback({
        status: "ok",
        orderData,
        storageData,
        adsData: "data" in adsData ? adsData.data ?? undefined : undefined,
      });

      setShowPanel(false);
    } catch (error) {
      if (error instanceof Error) {
        message.error(error.message);

        callback({
          status: "error",
          message: error.message,
        });
      }
    }
  }

  return (
    <>
      <Spin spinning={spinning} description={spinningDescription} fullscreen />
      <Button
        type="dashed"
        variant="solid"
        shape="round"
        size="medium"
        onClick={() => setShowPanel(!showPanel)}
      >
        {showPanel ? t("隐藏导入区") : t("显示导入区")}
      </Button>

      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-300 ease-in-out",
          showPanel ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">
          <div className="file-import-panel">
            <div className="file-upload-grid">
              <div className="file-upload-card">
                {!fileInputOrderName && (
                  <div className="file-upload-empty">
                    <input
                      className=" opacity-0 absolute top-0 left-0 right-0 bottom-0 cursor-pointer"
                      ref={fileInputOrderRef}
                      accept=".csv"
                      type="file"
                      name="orderfile"
                      id="orderfile"
                      onChange={handleFileChange}
                    />
                    <div className="file-upload-label">
                      {t("上传销售报表")}
                    </div>
                  </div>
                )}
                {fileInputOrderName && (
                  <div className="w-full h-[100px] flex flex-col pointer-events-non">
                    <div className="flex justify-between items-center py-1 px-2 shadow">
                      <Tag variant="outlined" color="red">
                        {t("销售报表")}
                      </Tag>
                      <Button
                        type="link"
                        size="small"
                        onClick={() => handleFileRemove("order")}
                      >
                        {t("清除")}
                      </Button>
                    </div>
                    <div className="file-upload-name break-all flex-1 p-2 overflow-auto">
                      {fileInputOrderName}
                    </div>
                  </div>
                )}
              </div>

              <div className="file-upload-card">
                {!fileInputStorageName && (
                  <div className="file-upload-empty">
                    <input
                      className=" opacity-0 absolute top-0 left-0 right-0 bottom-0 cursor-pointer"
                      ref={fileInputStorageRef}
                      accept=".csv"
                      type="file"
                      name="storagefile"
                      id="storagefile"
                      onChange={handleFileChange}
                    />
                    <div className="file-upload-label">
                      {t("上传仓储报表")}
                    </div>
                  </div>
                )}
                {fileInputStorageName && (
                  <div className="w-full h-[100px] flex flex-col pointer-events-non">
                    <div className="flex justify-between items-center py-1 px-2 shadow">
                      <Tag variant="outlined" color="red">
                        {t("仓储报表")}
                      </Tag>
                      <Button
                        type="link"
                        size="small"
                        onClick={() => handleFileRemove("storage")}
                      >
                        {t("清除")}
                      </Button>
                    </div>
                    <div className="file-upload-name break-all flex-1 p-2 overflow-auto">
                      {fileInputStorageName}
                    </div>
                  </div>
                )}
              </div>

              <div className="file-upload-card">
                {!fileInputAdsName && (
                  <div className="file-upload-empty">
                    <input
                      className=" opacity-0 absolute top-0 left-0 right-0 bottom-0 cursor-pointer"
                      ref={fileInputAdsRef}
                      accept=".pdf"
                      type="file"
                      name="adsfile"
                      id="adsfile"
                      onChange={handleFileChange}
                    />
                    <div className="file-upload-label">
                      {t("上传广告报表")}
                    </div>
                  </div>
                )}
                {fileInputAdsName && (
                  <div className="w-full h-[100px] flex flex-col pointer-events-non">
                    <div className="flex justify-between items-center py-1 px-2 shadow">
                      <Tag variant="outlined" color="red">
                        {t("广告报表")}
                      </Tag>
                      <Button
                        type="link"
                        size="small"
                        onClick={() => handleFileRemove("ads")}
                      >
                        {t("清除")}
                      </Button>
                    </div>
                    <div className="file-upload-name break-all flex-1 p-2 overflow-auto">
                      {fileInputAdsName}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className=" flex items-center justify-between">
              <div className=" w-1/2 m-auto">
                <Button
                  type="dashed"
                  block
                  shape="round"
                  size="large"
                  onClick={initFilesData}
                >
                  {t("开始统计")}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export default LoadFileCsv;
