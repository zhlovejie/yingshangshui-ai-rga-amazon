import { useEffect, useRef } from 'react';
import { Modal } from 'antd';
import { useI18n } from '@/i18n';

const PageBackGuard = () => {
  const { t } = useI18n();
  const tRef = useRef(t);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    let canBack = false;
    // 拦截历史后退
    history.pushState(null, '', location.href);

    const handlePop = () => {
      if (canBack) {
        history.back();
        return;
      }

      Modal.confirm({
        title: tRef.current('操作提示'),
        content: tRef.current('确定要返回上一页吗？未保存内容将会丢失'),
        okText: tRef.current('确定返回'),
        cancelText: tRef.current('取消'),
        onOk() {
          canBack = true;
          history.back();
        },
        onCancel() {
          // 取消则重新压历史，停留在当前页
          history.pushState(null, '', location.href);
        },
      });
    };

    window.addEventListener('popstate', handlePop);

    return () => {
      window.removeEventListener('popstate', handlePop);
    };
  }, []);

  return null;
};

export default PageBackGuard;
