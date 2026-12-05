// Прокси Repository: до готовности YDB методы отвечают 503, память не подменяет.
export function createRepositoryProxy() {
  let backend = null;

  const target = {
    setBackend(next) {
      backend = next;
    },
  };

  return new Proxy(target, {
    get(obj, prop) {
      if (prop === "setBackend") return obj.setBackend;
      return (...args) => {
        if (!backend) throw new Error("repository is not initialized");
        return backend[prop](...args);
      };
    },
  });
}
